use super::*;
mod shell_capture;
mod workspace;
use base64::Engine as _;
pub(crate) use shell_capture::*;
fn store_bytes(bytes: Vec<u8>, binary: bool) -> String {
    if binary {
        base64::engine::general_purpose::STANDARD.encode(bytes)
    } else {
        String::from_utf8(bytes).expect("validated UTF-8")
    }
}
use sha2::{Digest, Sha256};

struct FilePlan {
    entries: Vec<Value>,
    originals: Vec<RollbackFileCheckpoint>,
    targets: Vec<RollbackFileCheckpoint>,
    fingerprint: String,
    blocked: bool,
}

fn current_text(root: &Path, file: &RollbackFileCheckpoint) -> Result<Option<String>, ()> {
    let path = Path::new(&file.absolute_path);
    let relative = path.strip_prefix(root).map_err(|_| ())?;
    if relative.as_os_str().is_empty() {
        return Err(());
    }
    let mut cursor = root.to_path_buf();
    for part in relative.components() {
        if !matches!(part, std::path::Component::Normal(_)) {
            return Err(());
        }
        cursor.push(part);
        match fs::symlink_metadata(&cursor) {
            Ok(meta) => {
                if meta.is_symlink() {
                    return Err(());
                }
                #[cfg(windows)]
                {
                    use std::os::windows::fs::MetadataExt;
                    if meta.file_attributes() & 0x400 != 0
                        || part.as_os_str().to_string_lossy().contains(':')
                    {
                        return Err(());
                    }
                }
                if cursor == path && !meta.is_file() {
                    return Err(());
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(_) => return Err(()),
        }
    }
    if file.binary {
        fs::read(path)
            .map(|v| Some(store_bytes(v, true)))
            .map_err(|_| ())
    } else {
        fs::read_to_string(path).map(Some).map_err(|_| ())
    }
}

fn file_plan(session: &NativeSession, id: &str) -> FilePlan {
    let mut plan = FilePlan {
        entries: vec![],
        originals: vec![],
        targets: vec![],
        fingerprint: String::new(),
        blocked: false,
    };
    let mut seen = HashSet::new();
    let root = normalize_path(Path::new(
        session
            .snapshot
            .get("workingDir")
            .and_then(Value::as_str)
            .unwrap_or(""),
    ));
    let mut hash = Sha256::new();
    let latest: std::collections::HashMap<_, _> = session
        .rollback_checkpoints
        .iter()
        .skip_while(|c| c.id != id)
        .flat_map(|c| &c.changed_files)
        .map(|f| {
            (
                if cfg!(windows) {
                    f.absolute_path.to_lowercase()
                } else {
                    f.absolute_path.clone()
                },
                f,
            )
        })
        .collect();
    // Earliest captured contents win, including for files edited in later turns.
    for file in session
        .rollback_checkpoints
        .iter()
        .skip_while(|c| c.id != id)
        .flat_map(|c| &c.changed_files)
    {
        let key = if cfg!(windows) {
            file.absolute_path.to_lowercase()
        } else {
            file.absolute_path.clone()
        };
        let last = latest[&key];
        if !seen.insert(key) {
            continue;
        }
        let now = current_text(&root, file);
        let target = &file.before_content;
        let action = match &now {
            Err(_)
                if Path::new(&file.absolute_path).is_dir()
                    && file.before_exists
                    && target.is_none() =>
            {
                continue;
            }
            Err(_) => "unavailable",
            Ok(_) if file.before_exists && target.is_none() => "unavailable",
            Ok(text) if text == target => continue,
            Ok(text)
                if last
                    .after_exists
                    .is_some_and(|exists| exists != text.is_some()) =>
            {
                "unavailable"
            }
            Ok(Some(text))
                if last.expected_hash.is_some_and(|expected| {
                    let digest: [u8; 32] = if file.binary {
                        let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(text)
                        else {
                            return true;
                        };
                        Sha256::digest(bytes).into()
                    } else {
                        Sha256::digest(text.as_bytes()).into()
                    };
                    digest != expected
                }) =>
            {
                "unavailable"
            }
            Ok(_) if !file.before_exists => "removeCreatedFile",
            Ok(None) => "recreateFile",
            Ok(Some(_)) => "writePreviousContent",
        };
        plan.entries.push(
            json!({"path":file.path,"absolutePath":file.absolute_path,"restoreAction":action}),
        );
        if action == "unavailable" {
            plan.blocked = true;
            continue;
        }
        let mut original = file.clone();
        original.before_content = now.unwrap_or_default();
        original.before_exists = original.before_content.is_some();
        for value in [
            Some(&file.absolute_path),
            target.as_ref(),
            original.before_content.as_ref(),
        ] {
            if let Some(v) = value {
                hash.update([1]);
                hash.update(v.len().to_le_bytes());
                hash.update(v.as_bytes());
            } else {
                hash.update([0]);
            }
        }
        plan.originals.push(original);
        plan.targets.push(file.clone());
    }
    plan.fingerprint = format!("{:x}", hash.finalize());
    plan
}

// Background session bookkeeping also advances the journal. Bind an edit to the
// actual records that it would remove, not the unrelated journal sequence.
fn edit_revision(
    session: &NativeSession,
    checkpoint: &RollbackCheckpoint,
) -> AgentRuntimeResult<String> {
    let mut digest = Sha256::new();
    for (key, start) in [
        (
            "messages",
            checkpoint
                .before_message_count
                .max(checkpoint.before_messages.len()),
        ),
        (
            "tools",
            checkpoint
                .before_tool_count
                .max(checkpoint.before_tools.len()),
        ),
    ] {
        let rows = session.snapshot[key]
            .as_array()
            .map(Vec::as_slice)
            .unwrap_or_default();
        let affected = rows
            .get(start..)
            .ok_or_else(|| AgentRuntimeError::Core("会话记录已变化".into()))?;
        serde_json::to_writer(&mut digest, affected)
            .map_err(|e| AgentRuntimeError::Core(e.to_string()))?;
    }
    Ok(format!("{:x}", digest.finalize()))
}

pub(crate) fn rollback_preview(payload: Value) -> AgentRuntimeResult<Value> {
    let session_id = required_session_id(&payload)?;
    let message_id = string_opt(&payload, "messageId").unwrap_or_default();
    let state = state()
        .lock()
        .map_err(|_| AgentRuntimeError::Core("agent runtime state lock failed".to_string()))?;
    let Some(session) = state.sessions.get(&session_id) else {
        return Err(AgentRuntimeError::Core(format!(
            "session not found: {session_id}"
        )));
    };
    let Some(checkpoint) = session
        .rollback_checkpoints
        .iter()
        .find(|checkpoint| checkpoint.message_id == message_id)
    else {
        return Ok(json!({
            "sessionId": session_id,
            "messageId": message_id,
            "available": false,
            "checkpointAt": Value::Null,
            "removedMessageCount": 0,
            "changedFiles":[],
            "unavailableReason":"No rollback checkpoint is available for this message."
        }));
    };
    let before_count = checkpoint
        .before_message_count
        .max(checkpoint.before_messages.len());
    let removed_message_count = session
        .snapshot
        .get("messages")
        .and_then(Value::as_array)
        .map_or(0, Vec::len)
        .saturating_sub(before_count);
    if payload["editOnly"] == true {
        let original = &session.snapshot["messages"][before_count];
        if original["id"] != message_id
            || original["role"] != "user"
            || original["rollback"]["available"] != true
            || !session.snapshot["activeTurnId"].is_null()
        {
            return Err(AgentRuntimeError::Core("当前消息无法编辑".into()));
        }
        return Ok(
            json!({"editReady":true,"available":true,"revision":edit_revision(session,checkpoint)?,"checkpointId":checkpoint.id,"removedMessageCount":removed_message_count,
          "pageCitations":original["metadata"].get("pageCitations"),"transcriptCitations":original["metadata"].get("transcriptCitations"),
          "attachments":original["metadata"].get("fileAttachments").or_else(||original.get("fileAttachments"))}),
        );
    }
    let plan = file_plan(session, &checkpoint.id);
    Ok(json!({
        "sessionId":session_id,
        "messageId":message_id,
        "available":true,
        "checkpointId":checkpoint.id,
        "revision":session.snapshot.get("revision"),
        "checkpointAt":checkpoint.created_at,
        "removedMessageCount":removed_message_count,
        "warnings":session.rollback_checkpoints.iter().skip_while(|c|c.id!=checkpoint.id).flat_map(|c|c.warnings.iter()).collect::<std::collections::BTreeSet<_>>(),
        "changedFiles":plan.entries,
        "fileVersion":plan.fingerprint,
        "filesBlocked":plan.blocked,
        "restoreImpact": {
            "messages": removed_message_count,
            "files": plan.entries.len(),
            "artifacts": checkpoint.artifact_refs.len(),
        },
        "unavailableReason": Value::Null
    }))
}

fn truncate_conversation(
    session: &mut NativeSession,
    message_count: usize,
    tool_count: usize,
    checkpoint_id: &str,
) {
    if let Some(messages) = session
        .snapshot
        .get_mut("messages")
        .and_then(Value::as_array_mut)
    {
        messages.truncate(message_count);
    }
    // Protocol log entries are anchored to timeline messages; entries
    // anchored to removed messages (and unanchored leftovers of the dead
    // turn) are no longer reachable replay state.
    let retained_ids: HashSet<String> = session
        .snapshot
        .get("messages")
        .and_then(Value::as_array)
        .map(|messages| {
            messages
                .iter()
                .filter_map(|message| message.get("id").and_then(Value::as_str))
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    session.provider_protocol_log.retain(|entry| {
        entry
            .get("messageId")
            .and_then(Value::as_str)
            .is_some_and(|id| retained_ids.contains(id))
    });
    mark_dialog_dirty_from(session, message_count);
    if let Some(tools) = session
        .snapshot
        .get_mut("tools")
        .and_then(Value::as_array_mut)
    {
        tools.truncate(tool_count);
    }
    session.snapshot["activeTurnId"] = Value::Null;
    session.snapshot["turnStatus"] = Value::String("idle".to_string());
    session.snapshot["follow"] = json!({ "running": false, "activity": Value::Null });
    session
        .rollback_checkpoints
        .retain(|item| item.id != checkpoint_id && retained_ids.contains(&item.message_id));
    force_refresh_token_estimate(&mut session.snapshot);
}

fn apply_file_plan(
    session: &NativeSession,
    checkpoint: &RollbackCheckpoint,
    guarded: bool,
    version: Option<&str>,
) -> AgentRuntimeResult<(RollbackRestoreResult, RollbackCheckpoint)> {
    let plan = file_plan(session, &checkpoint.id);
    if plan.blocked || (guarded && version != Some(plan.fingerprint.as_str())) {
        return Err(AgentRuntimeError::Core(
            "文件已变化或不可恢复，请重新查看预览".into(),
        ));
    }
    let mut target = checkpoint.clone();
    target.changed_files = plan.targets;
    let result = restore_checkpoint_files(&target);
    if !result.errors.is_empty() {
        target.changed_files = plan
            .originals
            .into_iter()
            .take(result.restored_file_count + 1)
            .rev()
            .collect();
        let undo = restore_checkpoint_files(&target);
        return Err(AgentRuntimeError::Core(format!(
            "文件恢复失败，对话已保留：{} {}",
            result.errors.join(", "),
            undo.errors.join(", ")
        )));
    }

    target.changed_files = plan.originals;
    Ok((result, target))
}

// Called under the same session lock as the replacement turn.
pub(super) fn edit_conversation(
    session: &mut NativeSession,
    edit: &Value,
) -> AgentRuntimeResult<Option<RollbackCheckpoint>> {
    let reject = || AgentRuntimeError::Core("会话已变化，请重新编辑".into());
    let id = edit["messageId"].as_str().ok_or_else(reject)?;
    let checkpoint_id = edit["checkpointId"].as_str().ok_or_else(reject)?;
    let checkpoint = session
        .rollback_checkpoints
        .iter()
        .find(|c| c.id == checkpoint_id && c.message_id == id)
        .ok_or_else(reject)?;
    let index = checkpoint
        .before_message_count
        .max(checkpoint.before_messages.len());
    let tools = checkpoint
        .before_tool_count
        .max(checkpoint.before_tools.len());
    let original = &session.snapshot["messages"][index];
    if !edit["revision"].is_string()
        || edit_revision(session, checkpoint)? != edit["revision"]
        || !session.snapshot["activeTurnId"].is_null()
        || session.snapshot["turnStatus"] == "running"
        || original["id"] != id
        || original["role"] != "user"
        || original["rollback"]["available"] != true
        || tools > session.snapshot["tools"].as_array().map_or(0, Vec::len)
    {
        return Err(reject());
    }
    let undo = match edit.get("scope").and_then(Value::as_str) {
        Some("workspace") => {
            Some(apply_file_plan(session, checkpoint, true, edit["fileVersion"].as_str())?.1)
        }
        Some("conversation") | None if edit.get("fileVersion").is_none() => None,
        _ => return Err(reject()),
    };
    truncate_conversation(session, index, tools, checkpoint_id);
    Ok(undo)
}

pub(crate) fn rollback_restore(payload: Value) -> AgentRuntimeResult<Value> {
    rollback_restore_impl(payload, false)
}

pub(crate) fn rollback_restore_conversation(payload: Value) -> AgentRuntimeResult<Value> {
    rollback_restore_impl(payload, true)
}

fn rollback_restore_impl(payload: Value, conversation_only: bool) -> AgentRuntimeResult<Value> {
    let session_id = required_session_id(&payload)?;
    let message_id = string_opt(&payload, "messageId").unwrap_or_default();
    let checkpoint = {
        let state = state()
            .lock()
            .map_err(|_| AgentRuntimeError::Core("agent runtime state lock failed".to_string()))?;
        let session = state
            .sessions
            .get(&session_id)
            .ok_or_else(|| AgentRuntimeError::Core(format!("session not found: {session_id}")))?;
        session
            .rollback_checkpoints
            .iter()
            .find(|checkpoint| checkpoint.message_id == message_id)
            .cloned()
            .ok_or_else(|| {
                AgentRuntimeError::Core(format!(
                    "rollback checkpoint not found for message: {message_id}"
                ))
            })?
    };
    let callback = event_callback();
    let guarded = conversation_only
        || payload.get("revision").is_some()
        || payload.get("fileVersion").is_some();
    if !conversation_only {
        emit_with_callback(
            &callback,
            json!({"kind":"rollbackStarted","sessionId":session_id,"messageId":message_id}),
        );
    }
    let (removed_message_count, removed_tool_count, restore) = {
        let mut state = state()
            .lock()
            .map_err(|_| AgentRuntimeError::Core("agent runtime state lock failed".to_string()))?;
        let session = state
            .sessions
            .get_mut(&session_id)
            .ok_or_else(|| AgentRuntimeError::Core(format!("session not found: {session_id}")))?;
        if guarded
            && (session
                .snapshot
                .get("activeTurnId")
                .is_some_and(|id| !id.is_null())
                || payload.get("revision").and_then(Value::as_str).is_none()
                || payload.get("revision") != session.snapshot.get("revision")
                || payload.get("checkpointId").and_then(Value::as_str) != Some(&checkpoint.id)
                || !session
                    .rollback_checkpoints
                    .iter()
                    .any(|c| c.id == checkpoint.id))
        {
            return Err(AgentRuntimeError::Core(
                "stale conversation checkpoint".to_string(),
            ));
        }
        let message_count = if checkpoint.before_message_count > 0 {
            checkpoint.before_message_count
        } else {
            checkpoint.before_messages.len()
        };
        let tool_count = if checkpoint.before_tool_count > 0 {
            checkpoint.before_tool_count
        } else {
            checkpoint.before_tools.len()
        };
        if guarded
            && session
                .snapshot
                .get("messages")
                .and_then(|m| m.get(message_count))
                .and_then(|m| m.get("id"))
                .and_then(Value::as_str)
                != Some(message_id.as_str())
        {
            return Err(AgentRuntimeError::Core(
                "checkpoint position changed".to_string(),
            ));
        }
        let restore = if conversation_only {
            RollbackRestoreResult {
                restored_file_count: 0,
                errors: vec![],
            }
        } else {
            apply_file_plan(
                session,
                &checkpoint,
                guarded,
                payload.get("fileVersion").and_then(Value::as_str),
            )?
            .0
        };
        let removed_message_count = snapshot_array(&session.snapshot, "messages")
            .len()
            .saturating_sub(message_count) as u64;
        let removed_tool_count = snapshot_array(&session.snapshot, "tools")
            .len()
            .saturating_sub(tool_count) as u64;
        truncate_conversation(session, message_count, tool_count, &checkpoint.id);
        touch_session(session);
        state.save_state()?;
        (removed_message_count, removed_tool_count, restore)
    };
    emit_with_callback(
        &callback,
        json!({
            "kind": "rollbackFinished",
            "sessionId": session_id,
            "messageId": message_id,
            "removedMessageCount": removed_message_count,
            "removedToolCount": removed_tool_count,
            "restoredFileCount": restore.restored_file_count as u64,
        }),
    );
    Ok(json!({
        "sessionId": session_id,
        "messageId": message_id,
        "checkpointId": checkpoint.id,
        "restoredFileCount": restore.restored_file_count,
        "errors": restore.errors,
    }))
}

pub(crate) fn mutate_session(
    id: &str,
    mutate: impl FnOnce(&mut NativeSession) -> AgentRuntimeResult<Value>,
) -> AgentRuntimeResult<Value> {
    let mut state = state()
        .lock()
        .map_err(|_| AgentRuntimeError::Core("agent runtime state lock failed".to_string()))?;
    let session = state
        .sessions
        .get_mut(id)
        .ok_or_else(|| AgentRuntimeError::Core(format!("session not found: {id}")))?;
    let value = mutate(session)?;
    state.save_state()?;
    Ok(value)
}

pub(crate) fn rollback_checkpoint(
    session_id: &str,
    turn_id: &str,
    message_id: &str,
    session: &NativeSession,
) -> RollbackCheckpoint {
    let before_message_count = snapshot_array(&session.snapshot, "messages").len();
    let before_tool_count = snapshot_array(&session.snapshot, "tools").len();
    RollbackCheckpoint {
        warnings: vec![],
        id: format!("rollback-{}", Uuid::new_v4()),
        session_id: session_id.to_string(),
        turn_id: turn_id.to_string(),
        message_id: message_id.to_string(),
        created_at: now(),
        changed_files: Vec::new(),
        artifact_refs: Vec::new(),
        before_message_count,
        before_tool_count,
        before_messages: Vec::new(),
        before_tools: Vec::new(),
    }
}

pub(crate) fn snapshot_array(snapshot: &Value, key: &str) -> Vec<Value> {
    snapshot
        .get(key)
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
}

pub(crate) fn capture_before_write(session_id: &str, turn_id: &str, paths: &[&Path]) {
    if let Ok(mut state) = state().lock()
        && let Some(session) = state.sessions.get_mut(session_id)
    {
        let input = json!({"input":{"files":paths.iter().map(|path|json!({"path":path})).collect::<Vec<_>>()}});
        record_rollback_file_candidates(session, turn_id, &input, "toolStarted");
        session.dirty = true;
    }
}

pub(crate) fn record_rollback_file_candidates(
    session: &mut NativeSession,
    turn_id: &str,
    tool: &Value,
    event_kind: &str,
) {
    let Some(checkpoint_index) = session
        .rollback_checkpoints
        .iter()
        .rposition(|checkpoint| checkpoint.turn_id == turn_id)
    else {
        return;
    };
    let paths = rollback_candidate_paths(tool);
    if paths.is_empty() {
        return;
    }
    let working_dir = session
        .snapshot
        .get("workingDir")
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(current_working_dir()));
    for path in paths {
        let Some((display_path, absolute_path)) = resolve_rollback_path(&working_dir, &path) else {
            continue;
        };
        let checkpoint = &mut session.rollback_checkpoints[checkpoint_index];
        if event_kind == "toolFinished" {
            // A read-only tool must not turn a later manual edit into a rollback target.
            checkpoint.changed_files.retain_mut(|item| {
                if item.absolute_path != absolute_path
                    || (item.before_exists && item.before_content.is_none())
                {
                    return true;
                }
                let Ok(now) = current_text(&working_dir, item) else {
                    return true;
                };
                if now == item.before_content {
                    return false;
                }
                item.after_exists = Some(now.is_some());
                item.expected_hash = now.map(|text| {
                    if item.binary {
                        Sha256::digest(
                            base64::engine::general_purpose::STANDARD
                                .decode(text)
                                .expect("encoded by current_text"),
                        )
                        .into()
                    } else {
                        Sha256::digest(text.as_bytes()).into()
                    }
                });
                true
            });
            continue;
        }
        if event_kind != "toolStarted" {
            continue;
        }
        if checkpoint
            .changed_files
            .iter()
            .any(|file| file.absolute_path == absolute_path)
        {
            continue;
        }
        let mut candidate = RollbackFileCheckpoint {
            binary: false,
            path: display_path,
            absolute_path,
            before_exists: true,
            before_content: None,
            after_exists: None,
            after_content: None,
            expected_hash: None,
            artifact_refs: Vec::new(),
        };
        if let Ok(text) = current_text(&working_dir, &candidate) {
            candidate.before_exists = text.is_some();
            candidate.before_content = text;
        }
        checkpoint.changed_files.push(candidate);
    }
    if let Some(message_id) = session
        .rollback_checkpoints
        .get(checkpoint_index)
        .map(|checkpoint| checkpoint.message_id.clone())
    {
        update_message_rollback_from_checkpoint(session, &message_id);
    }
}

pub(crate) fn rollback_candidate_paths(tool: &Value) -> Vec<String> {
    let mut paths = Vec::new();
    collect_path_fields(tool.get("input"), &mut paths);
    collect_path_fields(tool.get("output"), &mut paths);
    if let Some(raw) = tool.pointer("/output/raw") {
        collect_path_fields(Some(raw), &mut paths);
    }
    paths.sort();
    paths.dedup();
    paths
}

pub(crate) fn collect_path_fields(value: Option<&Value>, paths: &mut Vec<String>) {
    let Some(value) = value else {
        return;
    };
    match value {
        Value::String(text) => {
            if looks_like_path(text) {
                paths.push(text.to_string());
            }
        }
        Value::Array(items) => {
            for item in items {
                collect_path_fields(Some(item), paths);
            }
        }
        Value::Object(object) => {
            for (key, value) in object {
                if matches!(
                    key.as_str(),
                    "path"
                        | "file"
                        | "filePath"
                        | "targetPath"
                        | "absolutePath"
                        | "relativePath"
                        | "changedFile"
                ) && let Some(text) = value.as_str()
                    && !text.trim().is_empty()
                {
                    paths.push(text.to_string());
                    continue;
                }
                if matches!(
                    key.as_str(),
                    "changedFiles" | "changed_files" | "files" | "fileChanges"
                ) {
                    collect_path_fields(Some(value), paths);
                }
            }
        }
        _ => {}
    }
}

pub(crate) fn looks_like_path(value: &str) -> bool {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.contains('\n') {
        return false;
    }
    trimmed.starts_with('/')
        || trimmed.starts_with("./")
        || trimmed.starts_with("../")
        || trimmed.starts_with("~/")
        || trimmed.starts_with("file://")
        || trimmed.contains('/')
}

pub(crate) fn resolve_rollback_path(
    working_dir: &Path,
    candidate: &str,
) -> Option<(String, String)> {
    let mut raw = candidate.trim().to_string();
    if raw.starts_with("file://") {
        raw = raw.trim_start_matches("file://").to_string();
    }
    if raw.starts_with("~/") {
        raw = dirs::home_dir()?
            .join(raw.trim_start_matches("~/"))
            .display()
            .to_string();
    }
    let candidate_path = PathBuf::from(&raw);
    let absolute = if candidate_path.is_absolute() {
        normalize_path(&candidate_path)
    } else {
        normalize_path(&working_dir.join(&candidate_path))
    };
    let working_dir = normalize_path(working_dir);
    if !absolute.starts_with(&working_dir) {
        return None;
    }
    let display = absolute
        .strip_prefix(&working_dir)
        .ok()
        .and_then(|path| path.to_str())
        .filter(|path| !path.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| absolute.display().to_string());
    Some((display, absolute.display().to_string()))
}

pub(crate) fn normalize_path(path: &Path) -> PathBuf {
    let mut normalized = PathBuf::new();
    for component in path.components() {
        match component {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                normalized.pop();
            }
            other => normalized.push(other.as_os_str()),
        }
    }
    normalized
}

pub(crate) fn update_message_rollback_from_checkpoint(
    session: &mut NativeSession,
    message_id: &str,
) {
    let Some(checkpoint) = session
        .rollback_checkpoints
        .iter()
        .find(|checkpoint| checkpoint.message_id == message_id)
    else {
        return;
    };
    let Some(messages) = session
        .snapshot
        .get_mut("messages")
        .and_then(Value::as_array_mut)
    else {
        return;
    };
    for (index, message) in messages.iter_mut().enumerate() {
        if message.get("id").and_then(Value::as_str) == Some(message_id) {
            message["rollback"] = json!({
                "available": true,
                "anchorId": checkpoint.id,
                "checkpointAt": checkpoint.created_at,
                "unavailableReason": Value::Null
            });
            mark_dialog_dirty_from(session, index);
            return;
        }
    }
}

pub(crate) struct RollbackRestoreResult {
    pub(crate) restored_file_count: usize,
    pub(crate) errors: Vec<String>,
}

pub(crate) fn restore_checkpoint_files(checkpoint: &RollbackCheckpoint) -> RollbackRestoreResult {
    let mut restored_file_count = 0;
    let mut errors = Vec::new();
    for file in &checkpoint.changed_files {
        if !errors.is_empty() {
            break;
        }
        let path = PathBuf::from(&file.absolute_path);
        if file.before_exists {
            match file.before_content.as_ref() {
                Some(content) => {
                    if let Some(parent) = path.parent()
                        && let Err(error) = fs::create_dir_all(parent)
                    {
                        errors.push(format!("{}: {}", file.path, error));
                        continue;
                    }
                    let decoded;
                    let bytes = if file.binary {
                        let Ok(data) = base64::engine::general_purpose::STANDARD.decode(content)
                        else {
                            errors.push(format!("{}: invalid backup", file.path));
                            continue;
                        };
                        decoded = data;
                        decoded.as_slice()
                    } else {
                        content.as_bytes()
                    };
                    match fs::write(&path, bytes) {
                        Ok(()) => restored_file_count += 1,
                        Err(error) => errors.push(format!("{}: {}", file.path, error)),
                    }
                }
                None => errors.push(format!(
                    "{}: previous file content was not captured",
                    file.path
                )),
            }
        } else if path.exists() {
            match fs::remove_file(&path) {
                Ok(()) => restored_file_count += 1,
                Err(error) => errors.push(format!("{}: {}", file.path, error)),
            }
        }
    }
    RollbackRestoreResult {
        restored_file_count,
        errors,
    }
}
