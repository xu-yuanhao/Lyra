use super::shell_secrets::ShellSecrets;
use super::*;

use std::collections::VecDeque;
use std::sync::atomic::{AtomicUsize, Ordering};

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::process::Command;
use tokio_util::sync::CancellationToken;
use tree_sitter::{Node, Parser};

/// Per-pipe drain timeout when collecting stdout/stderr after the child exits.
/// A pipe held open by a background descendant (`sleep 5 &`) blocks EOF and
/// trips this timeout — the partial output collected so far is returned and
/// `outputCollectionTimedOut` is set, matching the previous mpsc/thread
/// behaviour. No process is killed.
const OUTPUT_DRAIN_TIMEOUT: Duration = Duration::from_millis(500);

// Foreground work belongs to its turn, including work parked after a prediction
// miss. Explicit background terminal jobs use a separate lifecycle.
#[derive(Default)]
struct TurnShells {
    running: HashMap<u32, CancellationToken>,
    handles: HashMap<u32, (String, String)>,
    receipts: Vec<String>,
    changed: Arc<tokio::sync::Notify>,
}
// Single-flight only while the original inspection still owns a process.
// No result cache: a subsequent request must see edits and fresh output.
#[derive(Hash, PartialEq, Eq, Clone)]
struct InspectionKey {
    turn: String,
    cwd: PathBuf,
    command: String,
    shell: String,
}
struct InspectionLease(InspectionKey);
fn active_inspections() -> &'static Mutex<HashMap<InspectionKey, String>> {
    static JOBS: OnceLock<Mutex<HashMap<InspectionKey, String>>> = OnceLock::new();
    JOBS.get_or_init(|| Mutex::new(HashMap::new()))
}
impl InspectionLease {
    fn claim(key: InspectionKey, call: &str) -> Result<Self, String> {
        use std::collections::hash_map::Entry;
        match active_inspections().lock().unwrap().entry(key.clone()) {
            Entry::Occupied(job) => Err(job.get().clone()),
            Entry::Vacant(job) => {
                job.insert(call.into());
                Ok(Self(key))
            }
        }
    }
}
impl Drop for InspectionLease {
    fn drop(&mut self) {
        active_inspections().lock().unwrap().remove(&self.0);
    }
}

#[test]
fn active_inspection_is_scoped_and_released() {
    let key = InspectionKey {
        turn: "a".into(),
        cwd: ".".into(),
        command: "find .".into(),
        shell: "default".into(),
    };
    let owner = InspectionLease::claim(key.clone(), "first").unwrap();
    assert_eq!(
        InspectionLease::claim(key.clone(), "second").err().unwrap(),
        "first"
    );
    assert!(
        InspectionLease::claim(
            InspectionKey {
                turn: "other".into(),
                ..key.clone()
            },
            "third"
        )
        .is_ok()
    );
    drop(owner);
    assert!(InspectionLease::claim(key, "new").is_ok());
}

static FOREGROUND_SHELLS: OnceLock<Mutex<HashMap<String, TurnShells>>> = OnceLock::new();
fn foreground_shells() -> &'static Mutex<HashMap<String, TurnShells>> {
    FOREGROUND_SHELLS.get_or_init(|| Mutex::new(HashMap::new()))
}
pub(crate) fn finish_foreground_shells(turn_id: &str) {
    if let Some(jobs) = foreground_shells()
        .lock()
        .ok()
        .and_then(|mut all| all.remove(turn_id))
    {
        for token in jobs.running.values() {
            token.cancel();
        }
        jobs.changed.notify_one();
    }
}
pub(super) fn exec_handles(session: &str, turn: &str) -> Vec<Value> {
    let Ok(all) = foreground_shells().lock() else { return vec![] };
    let Some(jobs) = all.get(turn) else { return vec![] };
    jobs.handles.values().filter(|(owner,_)|owner==session)
        .map(|(_,id)|json!({"sessionId":id,"type":"exec","title":"Running command (Ctrl+C only)"})).collect()
}

pub(super) fn interrupt_exec(session: &str, turn: &str, input: &Value) -> Option<Value> {
    let id = input["sessionId"].as_str()?;
    let all = foreground_shells().lock().ok()?;
    let jobs = all.get(turn)?;
    let (pid,_) = jobs.handles.iter().find(|(_, (owner,call))|owner==session && call==id)?;
    if input["data"].as_str()!=Some("\u{3}") || input["createNew"]==true || input["backgroundCommand"]==true {
        return Some(json!({"ok":false,"message":"Non-interactive command. Await exit or send Ctrl+C only."}));
    }
    jobs.running.get(pid)?.cancel();
    Some(json!({"ok":true,"sessionId":id,"content":"Interrupt requested. Await exit confirmation."}))
}
pub(crate) fn push_terminal_receipt(turn_id: &str, receipt: String) {
    if let Ok(mut all) = foreground_shells().lock() {
        let jobs = all.entry(turn_id.to_owned()).or_default();
        jobs.receipts.push(receipt);
        jobs.changed.notify_one();
    }
}
pub(crate) fn wake_shell_waiter(turn_id: &str) {
    if let Ok(all) = foreground_shells().lock()
        && let Some(jobs) = all.get(turn_id)
    {
        jobs.changed.notify_one();
    }
}
fn finish_job(turn_id: &str, pid: u32, receipt: Option<String>) {
    if let Ok(mut all) = foreground_shells().lock()
        && let Some(jobs) = all.get_mut(turn_id)
        && jobs.running.remove(&pid).is_some()
    {
        jobs.handles.remove(&pid);
        if let Some(text) = receipt {
            jobs.receipts.push(text);
        }
        jobs.changed.notify_one();
        if jobs.running.is_empty() && jobs.receipts.is_empty() {
            all.remove(turn_id);
        }
    }
}
// Exit notices are tool data for the owning turn, never new requests.
pub(crate) fn shell_receipts(turn_id: &str) -> (Vec<String>, Option<Arc<tokio::sync::Notify>>) {
    let mut all = foreground_shells().lock().expect("foreground shells lock");
    let Some(jobs) = all.get_mut(turn_id) else {
        return (vec![], None);
    };
    let result = std::mem::take(&mut jobs.receipts);
    if jobs.running.is_empty() {
        all.remove(turn_id);
        (result, None)
    } else {
        (result, Some(jobs.changed.clone()))
    }
}
async fn stop_foreground_shell(
    child: &mut tokio::process::Child,
) -> Option<std::process::ExitStatus> {
    if let Ok(Some(status)) = child.try_wait() {
        return Some(status);
    }
    // Keep ownership of the unreaped child while signaling its process group.
    if let Some(pid) = child.id() {
        lyra_process_lifecycle_core::terminate_process_tree(pid, true);
    }
    child.wait().await.ok()
}

#[derive(Clone, Debug, Default)]
struct ShellCommandAst {
    executable: Option<String>,
    arguments: Vec<String>,
    executable_end: usize,
    /// End byte of the whole `command` node, so post-executable edits (the
    /// sudo -S injection) know where this command stops and the next one starts.
    command_end: usize,
    backgrounded: bool,
}

#[derive(Clone, Debug, Default)]
struct ShellAstAnalysis {
    commands: Vec<ShellCommandAst>,
    has_write_redirect: bool,
    has_parse_error: bool,
    has_dynamic_interpreter: bool,
}

/// Prepare a sudo command for stdin password injection: insert `-S` right
/// after `sudo` and strip `-n` / `--non-interactive` from sudo's own option
/// run. Stripping matters because `-n` makes sudo skip stdin entirely, so a
/// well-meant `sudo -n …` probe fails with "a password is required" even
/// though the password is about to be piped in — elevation mode means sudo is
/// pre-authorized, and the two flags contradict that. Only sudo's own option
/// run is touched (it ends at the first token not starting with `-`), so the
/// wrapped command's arguments (e.g. `pacman -nfoo`) are never modified.
/// Combined short flags like `-ln` are left alone; the standalone probe flags
/// are the shapes models actually emit.
fn prepare_sudo_stdin_command(command: &str, sudo: &ShellCommandAst) -> String {
    let zone_end = sudo.command_end.min(command.len());
    let insert_at = sudo.executable_end.min(zone_end);
    let zone = &command[insert_at..zone_end];

    let mut token_spans: Vec<(usize, usize)> = Vec::new();
    let mut index = 0usize;
    while index < zone.len() {
        if zone[index..].starts_with(char::is_whitespace) {
            index += 1;
            continue;
        }
        let end = zone[index..]
            .find(char::is_whitespace)
            .unwrap_or(zone.len() - index)
            + index;
        token_spans.push((index, end));
        index = end;
    }

    let mut prepared = String::with_capacity(command.len() + 3);
    prepared.push_str(&command[..insert_at]);
    prepared.push_str(" -S");
    let mut copied_up_to = 0usize;
    let mut in_option_run = true;
    for (start, end) in token_spans {
        let token = &zone[start..end];
        if in_option_run {
            if token == "-n" || token == "--non-interactive" {
                // Drop the token together with the whitespace before it so the
                // result never keeps a double space behind.
                copied_up_to = end;
                continue;
            }
            if !token.starts_with('-') {
                in_option_run = false;
            }
        }
        prepared.push_str(&zone[copied_up_to..end]);
        copied_up_to = end;
    }
    prepared.push_str(&zone[copied_up_to..]);
    prepared.push_str(&command[zone_end..]);
    prepared
}

#[cfg(test)]
mod sudo_stdin_prepare_tests {
    use super::*;

    fn sudo_ast(command: &str, executable_end: usize, command_end: usize) -> ShellCommandAst {
        ShellCommandAst {
            executable: Some("sudo".to_string()),
            arguments: Vec::new(),
            executable_end,
            command_end,
            backgrounded: false,
        }
    }

    #[test]
    fn strips_standalone_n_flag_from_sudo_option_run() {
        // Regression: a `sudo -n …` probe used to fail with "a password is
        // required" even when the elevation password was piped in, because -n
        // makes sudo skip stdin entirely. session-ce6240e2's first tool call
        // died exactly this way and spiralled into a source-reading detour.
        let command = "sudo -n true";
        let prepared = prepare_sudo_stdin_command(command, &sudo_ast(command, 4, command.len()));
        assert_eq!(prepared, "sudo -S true");
    }

    #[test]
    fn strips_long_form_non_interactive_flag() {
        let command = "sudo --non-interactive pacman -Syu";
        let prepared = prepare_sudo_stdin_command(command, &sudo_ast(command, 4, command.len()));
        assert_eq!(prepared, "sudo -S pacman -Syu");
    }

    #[test]
    fn inserts_s_only_when_no_non_interactive_flag_present() {
        let command = "sudo pacman -Syu";
        let prepared = prepare_sudo_stdin_command(command, &sudo_ast(command, 4, command.len()));
        assert_eq!(prepared, "sudo -S pacman -Syu");
    }

    #[test]
    fn leaves_wrapped_command_flags_untouched() {
        // `-n` belongs to pacman here, not to sudo: the option run ends at the
        // first non-flag token, so stripping must stop there.
        let command = "sudo pacman -n foo";
        let prepared = prepare_sudo_stdin_command(command, &sudo_ast(command, 4, command.len()));
        assert_eq!(prepared, "sudo -S pacman -n foo");
    }

    #[test]
    fn strips_only_within_the_sudo_segment_of_a_compound_line() {
        let command = "echo hi; sudo -k -n true; pacman -Qu";
        let executable_end = command.find("sudo").expect("sudo present") + "sudo".len();
        let prepared =
            prepare_sudo_stdin_command(command, &sudo_ast(command, executable_end, command.len()));
        assert_eq!(prepared, "echo hi; sudo -S -k true; pacman -Qu");
    }

    #[test]
    fn keeps_combined_short_flags() {
        // `-ln` is sudo's own combined flag run; only standalone probe flags
        // are stripped (documented limitation).
        let command = "sudo -ln true";
        let prepared = prepare_sudo_stdin_command(command, &sudo_ast(command, 4, command.len()));
        assert_eq!(prepared, "sudo -S -ln true");
    }

    #[test]
    fn bare_sudo_still_gets_s_inserted() {
        let command = "sudo";
        let prepared = prepare_sudo_stdin_command(command, &sudo_ast(command, 4, command.len()));
        assert_eq!(prepared, "sudo -S");
    }
}

pub(crate) async fn execute_shell_tool_adapter(
    session_id: &str,
    turn_id: &str,
    cancellation: &CancellationToken,
    tool_call_id: &str,
    tool_name: &str,
    display_name: &str,
    action: &str,
    arguments: Value,
    started_at: &str,
) -> Value {
    execute_native_tool_adapter(
        session_id,
        turn_id,
        cancellation,
        tool_call_id,
        tool_name,
        display_name,
        action,
        arguments,
        started_at,
    )
    .await
}

pub(crate) async fn tool_shell_run_async(
    session_id: &str,
    turn_id: &str,
    tool_call_id: &str,
    input: &Value,
    cancellation: &CancellationToken,
) -> NativeToolResult {
    let command = required_value_string(input, "command").map_err(|_| {
        NativeToolFailure::new(
            "bad_request",
            "command is required",
            "Pass the shell text as command and the directory as workdir.",
        )
    })?;
    let wants_background =
        value_bool(input, "runInBackground", false) || value_bool(input, "background", false);
    if command.trim().is_empty() {
        return Err(NativeToolFailure::new(
            "bad_command",
            "command is empty",
            "Retry with a non-empty command.",
        ));
    }
    if command.contains('\0') {
        return Err(NativeToolFailure::new(
            "bad_command",
            "command contains a NUL byte",
            "Retry with a valid shell command string.",
        ));
    }
    let powershell = matches!(input["shell"].as_str(), Some("powershell" | "pwsh"));
    if powershell && (!cfg!(windows) || wants_background) {
        return Err(NativeToolFailure::new(
            "unsupported_shell",
            "Direct PowerShell requires a Windows foreground command.",
            "Use the default shell or a terminal for background work.",
        ));
    }
    let analysis = analyze_shell_command(&command);
    let permission_granted = input
        .get("permissionGranted")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let command_kind = classify_shell_analysis(&analysis);
    if (powershell || shell_analysis_requires_permission(&analysis)) && !permission_granted {
        return Err(NativeToolFailure::new(
            "permission_required",
            "command is classified as high risk and was not executed without permission",
            "Request explicit user permission or choose a non-destructive validation command.",
        )
        .with_detail(json!({ "command": command, "commandKind": command_kind })));
    }
    if input["routedInterpreter"] == true || shell_requires_plan_mutation_gate(&analysis) {
        validate_plan_mutation_for_session(session_id, "shell mutation")?;
    }
    if !powershell && shell_analysis_invokes_apply_patch(&analysis) {
        let patch = extract_apply_patch_payload_from_shell_command(&command).ok_or_else(|| {
            NativeToolFailure::new(
                "apply_patch_shell_transport_invalid",
                "shell command appears to invoke apply_patch, but Lyra could not extract a Codex patch payload",
                "Use edit_file or write_file instead of apply_patch.",
            )
        })?;
        return tool_apply_patch(
            session_id,
            turn_id,
            tool_call_id,
            &json!({ "patch": patch, "source": "shell_apply_patch_intercept" }),
        );
    }
    let cwd = resolve_shell_cwd(
        session_id,
        value_string(input, "cwd").or_else(|| value_string(input, "workingDir")),
    )?;
    if (wants_background || shell_command_is_long_lived(&analysis))
        && input.get("sensitiveEnv").is_some()
    {
        return Err(NativeToolFailure::new(
            "sensitive_background_unsupported",
            "Credential injection requires a foreground command",
            "Run a bounded foreground command; do not write secrets into a terminal.",
        ));
    }
    if !powershell && (wants_background || shell_command_is_long_lived(&analysis)) {
        warn_rollback(session_id, turn_id, "独立后台终端的改动未自动备份。");
        return start_long_lived_in_background_terminal(
            session_id,
            turn_id,
            tool_call_id,
            &command,
            &cwd,
            command_kind,
        )
        .await;
    }
    let secrets = ShellSecrets::resolve(input).await?;
    let lease = if matches!(command_kind, "read" | "search" | "git")
        && !powershell
        && !shell_requires_plan_mutation_gate(&analysis)
        && input["routedInterpreter"] != true
        && input["sensitiveEnv"]
            .as_object()
            .is_none_or(|v| v.is_empty())
        && !turn_id.is_empty()
    {
        match InspectionLease::claim(
            InspectionKey {
                turn: turn_id.into(),
                cwd: cwd.absolute.clone(),
                command: command.clone(),
                shell: input["shell"].as_str().unwrap_or("default").into(),
            },
            tool_call_id,
        ) {
            Ok(owner) => Some(owner),
            Err(id) => {
                return Ok(NativeToolSuccess {
                    content: format!(
                        "Already in progress as {id}. No second process started. Await its result."
                    ),
                    raw: json!({"command":command,"commandStatus":"shared","originalCallId":id,"dispatched":false}),
                    recommended_next_action: None,
                });
            }
        }
    } else {
        None
    };
    // Rollback is independent of permission checks. Avoid indexing an entire
    // network workspace before a known inspection, even on the first call.
    let capture = if !powershell
        && input["routedInterpreter"] != true
        && inspection_only(&command, &analysis)
    {
        None
    } else {
        begin_shell_capture(session_id, turn_id).await
    };
    let predicted_timeout = predicted_exec_timeout(input)?;
    // Keep package writes in the foreground through the predicted wait.
    let timeout_ms = if command_kind == "mutation" {
        predicted_timeout.min(Duration::from_secs(60))
    } else { occupancy_wait(predicted_timeout) };
    let max_output = value_usize(
        input,
        "maxOutputBytes",
        DEFAULT_COMMAND_OUTPUT_BYTES,
        1_000_000,
    );
    // Windows: if the elevated helper is running, route ALL commands through
    // the named pipe so they execute with admin privileges.  If the helper is
    // down or unreachable, fall through to normal (non-elevated) execution.
    // The helper is synchronous (named-pipe I/O) — run it on a blocking thread
    // to avoid stalling the async runtime.
    #[cfg(target_os = "windows")]
    {
        let session_id_win = session_id.to_string();
        let turn_id_win = turn_id.to_string();
        let tool_call_id_win = tool_call_id.to_string();
        let command_win = command.clone();
        let cwd_display = cwd.display.clone();
        let cwd_absolute = cwd.absolute.clone();
        let timeout_ms_win = timeout_ms.as_millis() as u64;
        let max_output_win = max_output;
        let input_win = input.clone();
        let command_kind_win = command_kind.to_string();
        if let Some(pipe_name) =
            elevated_pipe_name().filter(|_| input.get("sensitiveEnv").is_none())
        {
            let pipe_name_win = pipe_name.clone();
            let helper_result = tokio::task::spawn_blocking(move || {
                try_execute_via_elevated_helper(
                    &session_id_win,
                    &turn_id_win,
                    &tool_call_id_win,
                    &command_win,
                    &ShellCwd {
                        absolute: cwd_absolute,
                        display: cwd_display,
                    },
                    timeout_ms_win,
                    max_output_win,
                    &input_win,
                    &command_kind_win,
                    &pipe_name_win,
                )
            })
            .await;
            match helper_result {
                Ok(None) => (), // No bytes sent.
                result => {
                    finish_shell_capture(capture).await;
                    return result.ok().flatten().unwrap_or_else(unknown_helper_result);
                }
            }
        }
    }
    // ponytail: sudo auto-resolve — 如果命令含 sudo 且进程内存中有提权密码，
    // 将 `sudo ` 替换为 `sudo -S `（从 stdin 读密码），spawn 后通过 stdin 注入。
    // 启发式检测 `sudo ` 子串，可能匹配字符串内的 sudo，但 elevation_secret 仅在
    // full_auto 模式下存在，此时用户已授权所有命令执行。
    let elevation = elevation_secret();
    let sudo_command = analysis
        .commands
        .iter()
        .filter(|_| !powershell)
        .find(|command| command.executable.as_deref() == Some("sudo"));
    let needs_sudo_stdin = elevation.is_some() && sudo_command.is_some();
    let command = if let (Some(_secret), Some(sudo)) = (elevation.as_deref(), sudo_command) {
        prepare_sudo_stdin_command(&command, sudo)
    } else {
        command
    };
    #[cfg(windows)]
    let script = if command_kind=="mutation" && !powershell && command.contains('|')
        && detect_windows_shell()==ShellKind::GitBash {
        format!("set -o pipefail\n{command}")
    } else {command.clone()};
    #[cfg(windows)]
    let mut command_builder = Command::from(crate::native_backend::windows_command_in(
        input["shell"].as_str().unwrap_or("default"),
        &script,
        &cwd.absolute,
    ));
    #[cfg(not(windows))]
    let mut command_builder = shell_command_builder(&command);
    configure_shell_child(&mut command_builder);
    command_builder
        .current_dir(&cwd.absolute)
        .stdin(if needs_sudo_stdin {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        // `false` = do NOT kill the child if the Child handle is dropped.
        // Background descendants (`sleep 5 &`, nohup, detached) legitimately
        // outlive the tool call — matches opencode `detached: true` / zed pty.
        .kill_on_drop(false);
    apply_allowed_env(input, &mut command_builder);
    secrets.apply(&mut command_builder);
    let mut child = command_builder.spawn().map_err(|error| {
        NativeToolFailure::new(
            "spawn_failed",
            format!("failed to start command: {error}"),
            "Retry with an installed executable and valid arguments.",
        )
    })?;
    // sudo -S 从 stdin 读密码 — spawn 后立即写入，drop stdin 触发 EOF
    if let Some(mut stdin) = needs_sudo_stdin.then(|| child.stdin.take()).flatten() {
        let _ = stdin
            .write_all(format!("{}\n", elevation.unwrap()).as_bytes())
            .await;
    }
    let child_process_id = child
        .id()
        .expect("tokio::process::Child::id returns Some until wait() completes");
    lyra_process_lifecycle_core::spawn_parent_death_watcher(child_process_id, true);
    let process_lifetime = cancellation.child_token();
    {
        let mut all = foreground_shells().lock().expect("foreground shells lock");
        let jobs = all.entry(turn_id.to_string()).or_default();
        jobs.running.insert(child_process_id, process_lifetime.clone());
        jobs.handles.insert(child_process_id,(session_id.to_owned(),tool_call_id.to_owned()));
    }
    // Read pipes while waiting so a loud command cannot fill the buffer and
    // deadlock, and so a prediction miss includes the output so far.
    // An explicit maxOutputBytes from the model caps the output head-only;
    // the default budget keeps head and tail.
    let explicit_output_cap = input.get("maxOutputBytes").is_some();
    let artifact_store = ToolArtifactStore::from_runtime_state();
    let output_buffer = |limit: usize, kind, suffix| {
        let mut buffer = if explicit_output_cap {
            HeadTailBytes::head_only(limit)
        } else {
            HeadTailBytes::new(limit)
        };
        buffer.artifact = artifact_store.as_ref().and_then(|store| {
            store.stream_text(
                session_id,
                turn_id,
                &format!("{tool_call_id}-{suffix}"),
                kind,
            )
        });
        buffer
    };
    let stdout_buf = Arc::new(Mutex::new(output_buffer(
        max_output,
        ToolArtifactKind::Stdout,
        "stdout",
    )));
    let stderr_buf = Arc::new(Mutex::new(output_buffer(
        max_output,
        ToolArtifactKind::Stderr,
        "stderr",
    )));
    let stdout_total = Arc::new(AtomicUsize::new(0));
    let stderr_total = Arc::new(AtomicUsize::new(0));
    let stdout_task = spawn_pipe_pump(
        child.stdout.take(),
        Arc::clone(&stdout_buf),
        Arc::clone(&stdout_total),
        secrets.clone(),
    );
    let stderr_task = spawn_pipe_pump(
        child.stderr.take(),
        Arc::clone(&stderr_buf),
        Arc::clone(&stderr_total),
        secrets.clone(),
    );
    // Predicted duration bounds the initial wait, never the process lifetime.
    let wait_started = Instant::now();
    let mut timed_out = false;
    let mut cancelled = false;
    let status: Option<std::process::ExitStatus> = {
        tokio::select! {
            biased;
            _ = process_lifetime.cancelled() => {
                cancelled = true;
                stop_foreground_shell(&mut child).await
            }
            result = child.wait() => {
                Some(result.map_err(|error| NativeToolFailure::new(
                    "command_failed",
                    format!("failed to wait for command: {error}"),
                    "Retry the command or use a terminal session.",
                ))?)
            }
            _ = tokio::time::sleep(timeout_ms) => {
                timed_out = true;
                None
            }
        }
    };
    let elapsed_ms = wait_started.elapsed().as_millis() as u64;
    let predicted_timeout_ms = predicted_timeout.as_millis() as u64;
    let still_running = timed_out;
    let output_collection_timed_out;
    let mut stdout_output;
    let mut stderr_output;
    if still_running {
        stdout_output = snapshot_live_pipe(&stdout_buf, &stdout_total);
        stderr_output = snapshot_live_pipe(&stderr_buf, &stderr_total);
        output_collection_timed_out = false;
        follow_exec_until_exit(
            lease,
            capture,
            child,
            stdout_task,
            stderr_task,
            Arc::clone(&stdout_buf),
            Arc::clone(&stderr_buf),
            stdout_total,
            stderr_total,
            session_id.to_string(),
            command.clone(),
            child_process_id,
            still_running,
            turn_id.to_string(),
            process_lifetime,
            tool_call_id.to_owned(),
            wait_started,
            secrets.clone(),
        );
    } else {
        finish_shell_capture(capture).await;
        // 成功退出后不杀进程组。后台子进程（nohup &、detached）合法存活。
        // A descendant holding the pipe blocks EOF — stop waiting for the
        // pumps after OUTPUT_DRAIN_TIMEOUT, abort them (so reader tasks never
        // outlive the turn), and return partial output. Descendants keep
        // running; a descendant that writes past the pipe buffer afterwards
        // sees EPIPE, which is the codex semantics short of a group kill.
        output_collection_timed_out =
            join_pipe_pumps(stdout_task, stderr_task, OUTPUT_DRAIN_TIMEOUT).await;
        stdout_output = snapshot_live_pipe(&stdout_buf, &stdout_total);
        stderr_output = snapshot_live_pipe(&stderr_buf, &stderr_total);
    }
    if !still_running {
        finish_job(turn_id, child_process_id, None);
    }
    stdout_output.text = secrets.redact(&stdout_output.text);
    stderr_output.text = secrets.redact(&stderr_output.text);
    let exit_code = status.as_ref().and_then(|s| s.code());
    let hint = if !powershell && !cancelled && exit_code.is_some_and(|code| code != 0) {
        let root = cwd.absolute.clone();
        let ast = analysis.clone();
        tokio::task::spawn_blocking(move || missing_read_hint(&root, &ast))
            .await
            .ok()
            .flatten()
    } else {
        None
    };
    let mut content = format!(
        "command: {}\ndescription: {}\ncwd: {}\nkind: {}\npid: {}\npredictedTimeoutMs: {}\nelapsedMs: {}\nstillRunning: {}\nexitCode: {:?}\nforegroundWaitExpired: {}\npredictionMissed: {}\nprocessGroupTerminated: {}\noutputCollectionTimedOut: {}\n\nstdout:\n{}\n\nstderr:\n{}",
        command,
        value_string(input, "description").unwrap_or_default(),
        cwd.display,
        command_kind,
        child_process_id,
        predicted_timeout_ms,
        elapsed_ms,
        still_running,
        exit_code,
        timed_out,
        timed_out && elapsed_ms >= predicted_timeout_ms,
        cancelled,
        output_collection_timed_out,
        stdout_output.text,
        stderr_output.text
    );
    if let Some(note) = hint {
        content.push_str("\n");
        content.push_str(&note);
    }
    if !still_running && !stderr_output.text.trim().is_empty() && exit_code == Some(0) {
        content
            .push_str("\nExit 0 with stderr. Verify individual results before claiming success.");
    }
    if still_running {
        content.push_str(&format!("\nRunning exec sessionId={tool_call_id}. Await exit before dependent work. Ctrl+C only via write_stdin."));
    }
    let stdout_ref = pipe_artifact_ref(&stdout_buf);
    let stderr_ref = pipe_artifact_ref(&stderr_buf);
    let success = status.as_ref().is_some_and(|s| s.success())
        && !timed_out
        && !cancelled
        && !output_collection_timed_out;
    Ok(NativeToolSuccess {
        content,
        raw: json!({
            "command": command,
            "cwd": cwd.display,
            "exitCode": exit_code,
            "success": (!still_running).then_some(success),
            "pid": child_process_id,
            "predictedTimeoutMs": predicted_timeout_ms,
            "elapsedMs": elapsed_ms,
            "stillRunning": still_running,
            "cancelledByTurn": cancelled,
            "timedOut": false,
            "commandStatus": if still_running { "running" } else if cancelled { "cancelled" } else if success && !stderr_output.text.trim().is_empty() { "diagnostics" } else if success { "succeeded" } else { "failed" },
            "predictionMissed": timed_out && elapsed_ms >= predicted_timeout_ms,
            "commandKind": command_kind,
            "description": value_string(input, "description"),
            "stdout": stdout_output.text,
            "stderr": stderr_output.text,
            "stdoutTruncated": stdout_output.truncated,
            "stderrTruncated": stderr_output.truncated,
            "stdoutBytes": stdout_output.total_bytes,
            "stderrBytes": stderr_output.total_bytes,
            "stdoutCollectionTimedOut": stdout_output.timed_out,
            "stderrCollectionTimedOut": stderr_output.timed_out,
            "outputCollectionTimedOut": output_collection_timed_out,
            "processGroupTerminated": cancelled,
            "processGroupSignal": null,
            "stdoutRef": stdout_ref,
            "stderrRef": stderr_ref,
            "activityKind": "shell",
            "rendererHint": "shell",
        }),
        recommended_next_action: if timed_out {
            Some(parked_exec_next_action(
                child_process_id,
                predicted_timeout,
                timeout_ms,
            ))
        } else if cancelled {
            Some(
                "The turn was cancelled. Its foreground command and process group were stopped."
                    .to_string(),
            )
        } else if output_collection_timed_out {
            Some(
                "Use write_stdin for commands that keep background processes or open output streams. Omit sessionId to create a private background terminal."
                    .to_string(),
            )
        } else if success {
            None
        } else if shell_analysis_has_command(&analysis, "git", Some("clone")) {
            Some(
                "git clone failed — likely network or auth issue. Don't retry the same clone. \
                 Check connectivity, verify the repo URL and credentials, or use a different access method."
                    .to_string(),
            )
        } else {
            Some(command_failure_hint(&stdout_output.text).to_string())
        },
    })
}

/// Test-only synchronous bridge: drives `tool_shell_run_async` on the engine
/// runtime via `block_on`. The 15 test call sites stay unchanged.
#[cfg(test)]
pub(crate) fn tool_shell_run(
    session_id: &str,
    turn_id: &str,
    tool_call_id: &str,
    input: &Value,
) -> NativeToolResult {
    crate::native_backend::turn_engine::block_on(tool_shell_run_async(
        session_id,
        turn_id,
        tool_call_id,
        input,
        &CancellationToken::new(),
    ))
}

struct ShellCwd {
    absolute: PathBuf,
    display: String,
}

pub(crate) fn command_failure_hint(stdout: &str) -> &'static str {
    if stdout.trim().is_empty() {
        "Check the failing operation before retrying. For unsupported queries use another source or report unavailable."
    } else {
        "Output may be partial. Keep verified fields, treat blanks as unknown. Use another source for missing facts. Do not repeat the whole command."
    }
}

fn resolve_shell_cwd(
    session_id: &str,
    raw_cwd: Option<String>,
) -> Result<ShellCwd, NativeToolFailure> {
    #[cfg(windows)]
    let raw_cwd = raw_cwd.map(|dir| {
        let value = dir.trim();
        if value.starts_with('/') && !value.starts_with("//")
            && let Ok(root) = shell_base_dir(session_id)
            && let Some((distro,_)) = crate::native_backend::windows_command::wsl_location(&root)
        {
            return format!(r"\\wsl.localhost\{}{}",distro,value.replace('/',"\\"));
        }
        posix_to_windows(value)
    });
    #[cfg(windows)]
    if let Some(dir) = raw_cwd.as_deref().map(str::trim)
        && Path::new(dir).has_root()
        && !Path::new(dir).is_absolute()
    {
        return Err(NativeToolFailure::new(
            "bad_cwd",
            format!(
                "No process started. {dir} has no Windows drive. Session directory: {}",
                shell_base_dir(session_id)?.display()
            ),
            "Omit workdir or supply a Windows path with a drive or UNC share.",
        ));
    }
    let candidate = match raw_cwd
        .as_deref()
        .map(str::trim)
        .filter(|cwd| !cwd.is_empty())
    {
        Some(cwd) => {
            if cwd.contains('\0') {
                return Err(NativeToolFailure::new(
                    "bad_cwd",
                    "cwd contains a NUL byte",
                    "Retry with a valid directory path.",
                ));
            }
            let path = PathBuf::from(cwd);
            if path.is_absolute() {
                path
            } else {
                shell_base_dir(session_id)?.join(path)
            }
        }
        None => shell_base_dir(session_id)?,
    };
    let absolute = candidate.canonicalize().map_err(|error| {
        NativeToolFailure::new(
            "bad_cwd",
            format!(
                "No process started. Cannot resolve workdir {} on {}: {error}",
                candidate.display(),
                std::env::consts::OS
            ),
            "Omit workdir to use the session directory, or supply a verified local directory.",
        )
    })?;
    if !absolute.is_dir() {
        return Err(NativeToolFailure::new(
            "bad_cwd",
            "cwd must be an existing directory",
            "Retry with an existing directory.",
        )
        .with_detail(json!({ "cwd": absolute.display().to_string() })));
    }
    Ok(ShellCwd {
        display: absolute.display().to_string(),
        absolute,
    })
}

fn shell_base_dir(session_id: &str) -> Result<PathBuf, NativeToolFailure> {
    let session_root = state()
        .lock()
        .map_err(|_| {
            NativeToolFailure::new(
                "runtime_state_unavailable",
                "agent runtime state lock failed",
                "Retry the tool call.",
            )
        })?
        .sessions
        .get(session_id)
        .and_then(|session| {
            let project_bound = session
                .snapshot
                .get("projectBound")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let working_dir = session
                .snapshot
                .get("workingDir")
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim();
            (project_bound && !working_dir.is_empty()).then(|| PathBuf::from(working_dir))
        });
    let base = match session_root {
        Some(root) => root,
        None => dirs::home_dir().ok_or_else(|| {
            NativeToolFailure::new(
                "cwd_unavailable",
                "failed to resolve user home directory",
                "Pass an explicit cwd and retry.",
            )
        })?,
    };
    base.canonicalize().map_err(|error| {
        NativeToolFailure::new(
            "bad_cwd",
            format!("failed to resolve default cwd: {error}"),
            "Bind the session to an existing project root or pass an existing cwd.",
        )
    })
}

#[cfg(any(not(windows), test))]
fn shell_command_builder(command: &str) -> Command {
    #[cfg(windows)]
    {
        let shell = detect_windows_shell();
        let path = detected_shell_path();
        build_shell_command(shell, &path, command, None)
    }
    #[cfg(not(windows))]
    {
        // Prefer a shell with pipeline status support on macOS and Linux.
        let mut builder = if Path::new("/bin/bash").is_file() {
            let mut bash = Command::new("/bin/bash");
            bash.args(["-o", "pipefail"]);
            bash
        } else {
            Command::new("sh")
        };
        builder.args(["-lc", command]);
        builder
    }
}

fn configure_shell_child(command: &mut Command) {
    lyra_process_lifecycle_core::configure_daemon_child_command(command.as_std_mut());
}

/// Output collected from a child pipe, bounded by `limit` bytes of buffered
/// text and a drain timeout. A background descendant holding the pipe open
/// keeps EOF pending → `timed_out = true` and the partial buffer is returned.
#[derive(Clone, Debug, Default)]
pub(crate) struct LimitedOutput {
    pub(crate) text: String,
    pub(crate) truncated: bool,
    pub(crate) total_bytes: usize,
    pub(crate) timed_out: bool,
}

fn predicted_exec_timeout(input: &Value) -> Result<Duration, NativeToolFailure> {
    match input.get("timeoutMs").or_else(|| input.get("timeout_ms")) {
        None | Some(Value::Null) => Ok(Duration::from_secs(120)),
        Some(value) => value
            .as_u64()
            .filter(|ms| *ms > 0)
            .map(Duration::from_millis)
            .ok_or_else(|| {
                NativeToolFailure::new(
                    "bad_request",
                    "timeout_ms must be a positive integer.",
                    "Omit timeout_ms to use the default foreground wait.",
                )
            }),
    }
}

/// Long builds yield after a start check. Shorter jobs share the occupancy cap.
fn occupancy_wait(predicted: Duration) -> Duration {
    if predicted > Duration::from_millis(EXEC_PROMOTE_PREDICTION_MS) {
        Duration::from_millis(EXEC_PROMOTE_START_CONFIRM_MS)
    } else {
        predicted.min(Duration::from_millis(EXEC_OCCUPANCY_CAP_MS))
    }
}

fn parked_exec_next_action(pid: u32, predicted: Duration, occupancy: Duration) -> String {
    if predicted > Duration::from_millis(EXEC_PROMOTE_PREDICTION_MS) {
        format!(
            "Predicted wait exceeds ten minutes, so the command was parked after a start check (pid={pid}) and was not killed. You will be notified when it exits. Do other work. Do not poll on a timer."
        )
    } else if occupancy < predicted {
        format!(
            "The command is still running (pid={pid}) after yielding this turn and was not killed. You will be notified when it exits. Do other work. Do not poll on a timer."
        )
    } else {
        format!(
            "Your predicted wait elapsed; the command is still running (pid={pid}) and was not killed. You will be notified when it exits. It remains owned by this turn and will be stopped when the turn ends. Do not claim it finished; await the exit notice if its result is required. Do not poll on a timer."
        )
    }
}

fn spawn_pipe_pump<R>(
    reader: Option<R>,
    buf: Arc<Mutex<HeadTailBytes>>,
    total: Arc<AtomicUsize>,
    secrets: ShellSecrets,
) -> tokio::task::JoinHandle<()>
where
    R: tokio::io::AsyncRead + Unpin + Send + 'static,
{
    tokio::spawn(async move {
        let Some(mut reader) = reader else {
            return;
        };
        let mut chunk = [0_u8; 8192];
        let mut redactor = secrets.stream();
        loop {
            match reader.read(&mut chunk).await {
                Ok(0) | Err(_) => {
                    let safe = redactor.push(&[], true);
                    if let Ok(mut buffer) = buf.lock() {
                        buffer.push(&safe);
                    }
                    break;
                }
                Ok(count) => {
                    total.fetch_add(count, Ordering::Relaxed);
                    if let Ok(mut buffer) = buf.lock() {
                        buffer.push(&redactor.push(&chunk[..count], false));
                    }
                }
            }
        }
    })
}

fn snapshot_live_pipe(buf: &Mutex<HeadTailBytes>, total: &AtomicUsize) -> LimitedOutput {
    if let Ok(buffer) = buf.lock() {
        let mut snapshot = buffer.snapshot();
        let reference = buffer
            .artifact
            .as_ref()
            .and_then(|artifact| artifact.reference());
        snapshot
            .text
            .push_str(&full_output_notice(reference.as_ref(), snapshot.truncated));
        return snapshot;
    }
    let total_bytes = total.load(Ordering::Relaxed);
    LimitedOutput {
        text: String::new(),
        truncated: total_bytes > 0,
        total_bytes,
        timed_out: false,
    }
}

fn pipe_artifact_ref(buf: &Mutex<HeadTailBytes>) -> Option<Value> {
    buf.lock().ok()?.artifact.as_ref()?.reference()
}

fn full_output_notice(reference: Option<&Value>, truncated: bool) -> String {
    if !truncated {
        return String::new();
    }
    match reference.and_then(|reference| reference["path"].as_str()) {
        Some(path) => format!("\n[Full collected output: {path}. Use read_file to inspect it.]"),
        None => "\n[Full output could not be saved; omitted bytes are unavailable.]".to_string(),
    }
}

async fn join_pipe_pumps(
    mut stdout_task: tokio::task::JoinHandle<()>,
    mut stderr_task: tokio::task::JoinHandle<()>,
    limit: Duration,
) -> bool {
    // Codex-style bounded drain: a descendant holding the pipe blocks EOF, so
    // past the deadline the readers are aborted instead of outliving the turn
    // (the buffers keep whatever was collected before the abort).
    let timed_out = tokio::time::timeout(limit, async {
        let _ = (&mut stdout_task).await;
        let _ = (&mut stderr_task).await;
    })
    .await
    .is_err();
    if timed_out {
        stdout_task.abort();
        stderr_task.abort();
    }
    timed_out
}

#[allow(clippy::too_many_arguments)]
fn follow_exec_until_exit(
    lease: Option<InspectionLease>,
    capture: Option<ShellCapture>,
    mut child: tokio::process::Child,
    stdout_task: tokio::task::JoinHandle<()>,
    stderr_task: tokio::task::JoinHandle<()>,
    stdout_buf: Arc<Mutex<HeadTailBytes>>,
    stderr_buf: Arc<Mutex<HeadTailBytes>>,
    stdout_total: Arc<AtomicUsize>,
    stderr_total: Arc<AtomicUsize>,
    session_id: String,
    command: String,
    pid: u32,
    notify: bool,
    turn_id: String,
    lifetime: CancellationToken,
    call_id: String,
    started: Instant,
    secrets: ShellSecrets,
) {
    crate::native_backend::turn_engine::runtime().spawn(async move {
        let (status, stopped) = tokio::select! {
            result = child.wait() => (result.ok(), false),
            _ = lifetime.cancelled() => (stop_foreground_shell(&mut child).await, true),
        };
        drop(lease);
        finish_shell_capture(capture).await;

        let drain_timeout = join_pipe_pumps(stdout_task, stderr_task, OUTPUT_DRAIN_TIMEOUT).await;
        let stdout = snapshot_live_pipe(&stdout_buf, &stdout_total);
        let stderr = snapshot_live_pipe(&stderr_buf, &stderr_total);
        let ok = !stopped && !drain_timeout && status.as_ref().is_some_and(std::process::ExitStatus::success);
        let raw = json!({
            "pid":pid,"stillRunning":false,"success":ok,"cancelledByTurn":stopped,
            "commandStatus":if stopped {"cancelled"} else if ok && !stderr.text.trim().is_empty() {"diagnostics"} else if ok {"succeeded"} else {"failed"},
            "exitCode":status.as_ref().and_then(std::process::ExitStatus::code),
            "elapsedMs":started.elapsed().as_millis() as u64,"outputCollectionTimedOut":drain_timeout,
            "stdout":secrets.redact(&stdout.text),"stderr":secrets.redact(&stderr.text),
            "stdoutRef":pipe_artifact_ref(&stdout_buf),"stderrRef":pipe_artifact_ref(&stderr_buf),
            "stdoutBytes":stdout.total_bytes,"stderrBytes":stderr.total_bytes,
            "stdoutTruncated":stdout.truncated,"stderrTruncated":stderr.truncated
        });
        let mut output=json!({"raw":raw,"content":format!("exitCode: {}\n{}\n{}",raw["exitCode"],raw["stdout"].as_str().unwrap_or_default(),raw["stderr"].as_str().unwrap_or_default())});
        if let Some((code,message))=super::native_executor::native_reported_failure(&raw){
            output["error"]=json!({"code":code,"message":message,"detail":super::native_executor::command_error_detail(&raw)});
        }
        crate::native_backend::activity::settle_shell(&session_id,&turn_id,&call_id,output);
        if !stopped && !status.as_ref().is_some_and(std::process::ExitStatus::success) {
            crate::native_backend::command_log::background(&session_id, &turn_id, pid, status.as_ref().and_then(std::process::ExitStatus::code));
        }
        if !notify || stopped {
            finish_job(&turn_id, pid, None);
            return;
        }
        let receipt = crate::native_backend::poke::exec_command_exit_prompt(&json!({
            "sessionId": session_id,
            "reason": "exec_command_exited",
            "command": {
                "commandText": command,
                "pid": pid,
                "status": if status.as_ref().is_some_and(std::process::ExitStatus::success) {
                    "completed"
                } else {
                    "exited"
                },
                "exitCode": status.as_ref().and_then(std::process::ExitStatus::code),
                "stdout": secrets.redact(&stdout.text),
                "stderr": secrets.redact(&stderr.text),
            }
        }));
        finish_job(&turn_id, pid, Some(receipt));
    });
}

fn node_has_dynamic_syntax(node: Node<'_>) -> bool {
    if matches!(
        node.kind(),
        "variable_expansion"
            | "command_substitution"
            | "process_substitution"
            | "arithmetic_expansion"
            | "simple_expansion"
    ) {
        return true;
    }
    let mut cursor = node.walk();
    node.children(&mut cursor).any(node_has_dynamic_syntax)
}

fn static_shell_token(node: Node<'_>, source: &[u8]) -> Option<String> {
    if node_has_dynamic_syntax(node) {
        return None;
    }
    let text = node.utf8_text(source).ok()?;
    let tokens = shlex::split(text)?;
    (tokens.len() == 1).then(|| tokens[0].to_ascii_lowercase())
}

fn executable_name(value: &str) -> String {
    Path::new(value)
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or(value)
        .to_ascii_lowercase()
}

fn file_redirect_writes(node: Node<'_>, source: &[u8]) -> bool {
    let Ok(text) = node.utf8_text(source) else {
        return true;
    };
    let trimmed = text.trim_start();
    let operator = trimmed.trim_start_matches(|character: char| character.is_ascii_digit());
    if let Some(destination) = operator.strip_prefix(">&") {
        let destination = destination.trim_start();
        return !(destination.starts_with('-')
            || destination
                .chars()
                .next()
                .is_some_and(|character| character.is_ascii_digit()));
    }
    let destination = operator
        .trim_start_matches(['&', '<', '>'])
        .trim()
        .split_whitespace()
        .next()
        .unwrap_or_default()
        .trim_matches(['\'', '"']);
    if redirect_destination_is_sink(destination) {
        return false;
    }
    operator.starts_with('>') || operator.starts_with("&>") || operator.starts_with("<>")
}

fn redirect_destination_is_sink(destination: &str) -> bool {
    matches!(
        destination,
        "/dev/null" | "/dev/stdout" | "/dev/stderr" | "nul" | "NUL"
    ) || destination
        .strip_prefix("/dev/fd/")
        .or_else(|| destination.strip_prefix("/proc/self/fd/"))
        .is_some_and(|fd| !fd.is_empty() && fd.chars().all(|character| character.is_ascii_digit()))
}

/// True when this command's statement is terminated with `&`.
/// Does not treat redirect tokens (`2>&1`, `&>`) as job control.
fn command_is_backgrounded(mut node: Node<'_>, source: &[u8]) -> bool {
    while let Some(parent) = node.parent() {
        let mut cursor = parent.walk();
        let children: Vec<Node<'_>> = parent.children(&mut cursor).collect();
        if let Some(index) = children.iter().position(|child| child.id() == node.id()) {
            if children
                .get(index + 1)
                .is_some_and(|sibling| sibling.utf8_text(source).ok() == Some("&"))
            {
                return true;
            }
        }
        node = parent;
    }
    false
}

fn collect_shell_ast(node: Node<'_>, source: &[u8], analysis: &mut ShellAstAnalysis) {
    if node.kind() == "command" {
        let executable_node = node.child_by_field_name("name");
        let executable = executable_node
            .and_then(|name| static_shell_token(name, source))
            .map(|name| executable_name(&name));
        let executable_end = executable_node
            .map(|name| name.end_byte())
            .unwrap_or_default();
        let command_end = node.end_byte();
        let mut arguments = Vec::new();
        let mut cursor = node.walk();
        for argument in node.children_by_field_name("argument", &mut cursor) {
            if let Some(argument) = static_shell_token(argument, source) {
                arguments.push(argument);
            }
        }
        analysis.commands.push(ShellCommandAst {
            executable,
            arguments,
            executable_end,
            command_end,
            backgrounded: command_is_backgrounded(node, source),
        });
    } else if node.kind() == "file_redirect" && file_redirect_writes(node, source) {
        analysis.has_write_redirect = true;
    }
    let mut cursor = node.walk();
    for child in node.children(&mut cursor) {
        collect_shell_ast(child, source, analysis);
    }
}

fn effective_shell_command(command: &ShellCommandAst) -> Option<(String, &[String])> {
    let executable = command.executable.as_deref()?;
    if executable == "sudo" {
        let index = command
            .arguments
            .iter()
            .position(|argument| !argument.starts_with('-'))?;
        return Some((
            executable_name(&command.arguments[index]),
            &command.arguments[index + 1..],
        ));
    }
    if executable == "env" {
        let index = command.arguments.iter().position(|argument| {
            !argument.starts_with('-')
                && !argument.split_once('=').is_some_and(|(name, _)| {
                    !name.is_empty()
                        && name
                            .chars()
                            .all(|character| character.is_ascii_alphanumeric() || character == '_')
                })
        })?;
        return Some((
            executable_name(&command.arguments[index]),
            &command.arguments[index + 1..],
        ));
    }
    Some((executable.to_string(), &command.arguments))
}

fn analyze_shell_command(command: &str) -> ShellAstAnalysis {
    let mut parser = Parser::new();
    if parser
        .set_language(&tree_sitter_bash::LANGUAGE.into())
        .is_err()
    {
        return ShellAstAnalysis {
            has_parse_error: true,
            ..ShellAstAnalysis::default()
        };
    }
    let Some(tree) = parser.parse(command, None) else {
        return ShellAstAnalysis {
            has_parse_error: true,
            ..ShellAstAnalysis::default()
        };
    };
    let mut analysis = ShellAstAnalysis {
        has_parse_error: tree.root_node().has_error(),
        ..ShellAstAnalysis::default()
    };
    collect_shell_ast(tree.root_node(), command.as_bytes(), &mut analysis);
    analysis.has_dynamic_interpreter = analysis.commands.iter().any(|command| {
        let Some((executable, arguments)) = effective_shell_command(command) else {
            return true;
        };
        match executable.as_str() {
            "bash" | "sh" | "zsh" => arguments.iter().any(|argument| argument == "-c"),
            "node" | "ruby" | "perl" => arguments.iter().any(|argument| argument == "-e"),
            "python" | "python3" => arguments.iter().any(|argument| argument == "-c"),
            "pwsh" | "powershell" => arguments
                .iter()
                .any(|argument| matches!(argument.as_str(), "-c" | "-command")),
            _ => false,
        }
    });
    analysis
}

fn shell_analysis_has_command(
    analysis: &ShellAstAnalysis,
    executable: &str,
    subcommand: Option<&str>,
) -> bool {
    analysis.commands.iter().any(|command| {
        effective_shell_command(command).is_some_and(|(actual, arguments)| {
            actual == executable
                && subcommand.is_none_or(|expected| {
                    arguments.first().is_some_and(|actual| actual == expected)
                })
        })
    })
}

fn shell_command_has_argument(command: &ShellCommandAst, argument: &str) -> bool {
    effective_shell_command(command)
        .is_some_and(|(_, arguments)| arguments.iter().any(|value| value == argument))
}

fn shell_analysis_invokes_apply_patch(analysis: &ShellAstAnalysis) -> bool {
    shell_analysis_has_command(analysis, "apply_patch", None)
}

fn extract_apply_patch_payload_from_shell_command(command: &str) -> Option<String> {
    let begin = command.find("*** Begin Patch")?;
    let end = command.find("*** End Patch")?;
    let end = end + "*** End Patch".len();
    command.get(begin..end).map(str::to_string)
}

fn long_lived_exec_failure() -> NativeToolFailure {
    NativeToolFailure::new(
        "use_background_terminal",
        "This command keeps running and does not exit, so exec_command cannot wait for it.",
        "Use write_stdin to start it in a background terminal. Omit sessionId to create a private terminal. Only the active owning turn receives its exit.",
    )
}

fn shell_command_is_long_lived(analysis: &ShellAstAnalysis) -> bool {
    analysis.commands.iter().any(|command| {
        if command.backgrounded {
            return false;
        }
        let Some((tool, arguments)) = effective_shell_command(command) else {
            return false;
        };
        let tool = tool.as_str();
        if matches!(
            tool,
            "vite" | "webpack-dev-server" | "nodemon" | "forever" | "pm2" | "serve" | "watch"
        ) {
            return true;
        }
        if tool == "next"
            && arguments
                .first()
                .is_some_and(|argument| matches!(argument.as_str(), "dev" | "start"))
        {
            return true;
        }
        if matches!(tool, "npm" | "pnpm" | "yarn" | "bun") {
            if arguments
                .first()
                .is_some_and(|argument| matches!(argument.as_str(), "dev" | "serve" | "start"))
            {
                return true;
            }
            if arguments.windows(2).any(|pair| {
                pair[0] == "run" && matches!(pair[1].as_str(), "dev" | "serve" | "watch" | "start")
            }) {
                return true;
            }
        }
        if matches!(tool, "python" | "python3")
            && arguments
                .windows(2)
                .any(|pair| pair[0] == "-m" && pair[1] == "http.server")
        {
            return true;
        }
        if tool == "cargo"
            && arguments
                .first()
                .is_some_and(|argument| argument == "watch")
        {
            return true;
        }
        if tool == "docker"
            && arguments.windows(2).any(|pair| pair == ["compose", "up"])
            && !arguments
                .iter()
                .any(|argument| argument == "-d" || argument == "--detach")
        {
            return true;
        }
        if matches!(tool, "docker-compose" | "podman-compose")
            && arguments.first().is_some_and(|argument| argument == "up")
            && !arguments
                .iter()
                .any(|argument| argument == "-d" || argument == "--detach")
        {
            return true;
        }
        tool == "tail"
            && arguments.iter().any(|argument| {
                argument == "-f" || argument == "--follow" || argument.starts_with("--follow=")
            })
    })
}

async fn start_long_lived_in_background_terminal(
    session_id: &str,
    turn_id: &str,
    tool_call_id: &str,
    command: &str,
    cwd: &ShellCwd,
    command_kind: &str,
) -> NativeToolResult {
    let Some(dispatcher) = host_dispatcher() else {
        return Err(long_lived_exec_failure());
    };
    let payload = attach_runtime_cancellation(
        json!({
            "text": command,
            "appendNewline": true,
            "target": "private",
            "createNew": true,
            "backgroundCommand": true,
            "cwd": cwd.display,
            "title": command.chars().take(80).collect::<String>(),
        }),
        session_id,
        turn_id,
        tool_call_id,
        "terminal",
        "write",
    );
    let host = invoke_host_capability_with_timeout_async(
        dispatcher,
        "terminal.write".to_string(),
        payload,
        DEFAULT_HOST_TOOL_TIMEOUT_MS,
    )
    .await
    .map_err(|error| {
        NativeToolFailure::new(
            "use_background_terminal",
            format!("Failed to start the command in a background terminal: {error}"),
            "Retry with write_stdin, omitting sessionId to create a private terminal.",
        )
    })?;
    if let Some(message) = host
        .get("error")
        .and_then(|error| error.get("message").or(Some(error)))
        .and_then(Value::as_str)
    {
        return Err(NativeToolFailure::new(
            "use_background_terminal",
            message.to_string(),
            "Retry with write_stdin, omitting sessionId to create a private terminal.",
        ));
    }
    let terminal_session_id = host
        .pointer("/target/sessionId")
        .or_else(|| host.get("sessionId"))
        .and_then(Value::as_str)
        .filter(|v| !v.is_empty())
        .ok_or_else(|| {
            NativeToolFailure::new(
                "terminal_missing_handle",
                "No terminal handle returned.",
                "Inspect terminal_list before retrying.",
            )
        })?;
    let shared = host["shared"] == true;
    let running = host["running"].as_bool().unwrap_or(true);
    let state = if shared {
        "Already running"
    } else if running {
        "Started"
    } else {
        "Exited"
    };
    let output = host.get("output").and_then(Value::as_str).unwrap_or("");
    let content = format!(
        "{state} in a background terminal.\ncommand: {command}\ncwd: {}\nkind: {command_kind}\nterminalSessionId: {terminal_session_id}\nrunning: {running}\n\n{output}",
        cwd.display
    );
    Ok(NativeToolSuccess {
        content,
        raw: json!({
            "command": command,
            "cwd": cwd.display,
            "commandKind": command_kind,
            "background": true,
            "running": running,
            "stillRunning": running,
            "commandStatus": if shared {"shared"} else if running {"running"} else {"exited"},
            "sessionId": terminal_session_id,
            "exitCode": host["exitCode"],
            "stdout": output,
            "activityKind": "shell",
            "rendererHint": "shell",
            "host": host,
        }),
        recommended_next_action: Some(
            "Use terminal_read with this sessionId for output. Do not restart a running job."
                .to_string(),
        ),
    })
}

#[cfg(test)]
pub(crate) fn classify_shell_command(command: &str) -> &'static str {
    classify_shell_analysis(&analyze_shell_command(command))
}

pub(crate) fn needs_shell_baseline(input: &Value) -> bool {
    input["command"].as_str().is_some_and(|command| {
        input["routedInterpreter"] == true
            || matches!(input["shell"].as_str(), Some("powershell" | "pwsh"))
            || !inspection_only(command, &analyze_shell_command(command))
    })
}

fn inspection_only(source: &str, analysis: &ShellAstAnalysis) -> bool {
    if analysis.has_parse_error
        || analysis.has_dynamic_interpreter
        || analysis.has_write_redirect
        || analysis.commands.is_empty()
        || source
            .replace(r"\|", "|")
            .contains(['$', '\x60', '(', ')', '{', '}', '\\'])
    {
        return false;
    }
    analysis.commands.iter().all(|cmd| {
        let Some(name) = cmd.executable.as_deref() else {
            return false;
        };
        if cmd.backgrounded
            || !source.get(..cmd.executable_end).is_some_and(|prefix| {
                prefix.strip_suffix(name).is_some_and(|before| {
                    before.is_empty() || before.ends_with([' ', '\n', '\t', '|', ';', '&'])
                })
            })
        {
            return false;
        }
        let args = &cmd.arguments;
        match name {
            "ls" | "cat" | "head" | "tail" | "wc" | "pwd" | "echo" | "grep" | "du" => true,
            "sed" => {
                let tail = source[cmd.executable_end..cmd.command_end].trim();
                let mut words = tail.split_ascii_whitespace();
                words.next() == Some("-n")
                    && words
                        .next()
                        .and_then(|s| s.strip_suffix('p'))
                        .is_some_and(|range| range.split(',').all(|n| n.parse::<u32>().is_ok()))
                    && words.all(|path| {
                        !path.starts_with('-')
                            && path
                                .bytes()
                                .all(|c| c.is_ascii_alphanumeric() || b"./_-".contains(&c))
                    })
            }
            "xargs" => source[cmd.executable_end..cmd.command_end]
                .trim_start()
                .starts_with("grep "),
            "find" => args.iter().all(|a| {
                !a.starts_with('-')
                    || matches!(
                        a.as_str(),
                        "-name"
                            | "-iname"
                            | "-type"
                            | "-maxdepth"
                            | "-mindepth"
                            | "-path"
                            | "-not"
                            | "-print"
                            | "-o"
                    )
            }),
            "sort" => source[cmd.executable_end..cmd.command_end]
                .trim()
                .is_empty(),
            "git" if args.first().is_some_and(|a| a == "status") => args.iter().skip(1).all(|a| {
                matches!(
                    a.as_str(),
                    "--short" | "--branch" | "-s" | "-b" | "-sb" | "--porcelain"
                )
            }),
            "git" => {
                args.first().is_some_and(|op| {
                    matches!(
                        op.as_str(),
                        "log" | "ls-files" | "rev-parse" | "ls-tree" | "show-ref"
                    )
                }) && args.iter().skip(1).all(|a| {
                    !a.starts_with('-')
                        || matches!(
                            a.as_str(),
                            "--oneline" | "--short" | "--stat" | "--name-only" | "--" | "-n"
                        )
                        || a.strip_prefix('-')
                            .is_some_and(|v| v.parse::<u32>().is_ok())
                })
            }
            _ => false,
        }
    })
}

// A failed literal read can have an empty stderr (redirection). Suggest names
// from the same directory only. Never run a guessed replacement command.
fn missing_read_hint(root: &Path, analysis: &ShellAstAnalysis) -> Option<String> {
    let cmd = analysis.commands.last()?;
    if !matches!(
        cmd.executable.as_deref()?,
        "cat" | "head" | "tail" | "sed" | "grep" | "wc" | "ls"
    ) || analysis
        .commands
        .iter()
        .any(|c| c.executable.as_deref() == Some("cd"))
    {
        return None;
    }
    let name = cmd.arguments.last()?;
    missing_path_hint(root, name)
}

pub(super) fn missing_path_hint(root: &Path, name: &str) -> Option<String> {
    if name.starts_with('-')
        || name.len() > 512
        || !name
            .chars()
            .all(|c| c.is_alphanumeric() || "/._- ".contains(c))
    {
        return None;
    }
    let path = Path::new(name);
    let ext = path.extension()?;
    if !path
        .components()
        .all(|c| matches!(c, std::path::Component::Normal(_)))
    {
        return None;
    }
    let parent = root.join(path.parent()?).canonicalize().ok()?;
    if !parent.starts_with(root.canonicalize().ok()?)
        || parent.join(path.file_name()?).try_exists().ok()?
    {
        return None;
    }
    let words = |v: &str| {
        v.split(['-', '_', '.'])
            .filter(|w| w.len() >= 3)
            .map(str::to_lowercase)
            .collect::<Vec<_>>()
    };
    let wanted = words(path.file_stem()?.to_str()?);
    let mut names = Vec::new();
    for entry in std::fs::read_dir(parent).ok()?.take(256).flatten() {
        let candidate = entry.path();
        if candidate.extension() != Some(ext) {
            continue;
        }
        let Some(label) = candidate.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if label.len() <= 120
            && !label.starts_with('.')
            && !label.contains(char::is_control)
            && words(candidate.file_stem()?.to_str()?)
                .iter()
                .any(|w| wanted.contains(w))
        {
            names.push(label.to_owned());
            if names.len() == 3 {
                break;
            }
        }
    }
    Some(if names.is_empty() {
        format!("File not found: {name}. List its parent with glob before reading.")
    } else {
        format!(
            "File not found: {name}. Related names in that directory: {names:?}. Verify before reading."
        )
    })
}

#[test]
fn inspection_capture_and_missing_inputs() {
    for (source, read) in [
        ("ls -la && git log --oneline -5 2>/dev/null | head", true),
        (
            "pwd; git status --short --branch; find . -type d | sort | head -160",
            true,
        ),
        ("sort -o file", false),
        ("ls && find src -type f | head -5", true),
        ("ls; git log --output=changed", false),
        ("ls > changed", false),
        (r"grep 'foo\|bar' file; sed -n 1,20p docs/a.md", true),
        ("sed -n 1,20p -i file", false),
        ("find . -name foo | xargs grep -l bar", true),
        ("find . | xargs rm", false),
        ("ls; find . -delete", false),
        ("ls; unknown", false),
        ("ls $(touch changed)", false),
        ("./ls", false),
    ] {
        assert_eq!(
            inspection_only(source, &analyze_shell_command(source)),
            read,
            "{source}"
        );
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let hint = |cmd| missing_read_hint(root, &analyze_shell_command(cmd));
    assert!(
        hint("head -40 Cargo-missing.toml 2>/dev/null")
            .unwrap()
            .contains("Cargo.toml")
    );
    assert!(hint("cat Cargo.toml").is_none());
    assert!(hint("cat ../missing.toml").is_none());
}

fn shell_requires_plan_mutation_gate(analysis: &ShellAstAnalysis) -> bool {
    // codex/opencode treat dynamic interpreters (python -c, node -e, …) and
    // unparseable commands as opaque: their payloads are never parsed, so
    // they cannot be proven read-only and stay gated during plan phases.
    classify_shell_analysis(analysis) == "mutation"
        || analysis.has_dynamic_interpreter
        || analysis.has_parse_error
}

fn classify_shell_analysis(analysis: &ShellAstAnalysis) -> &'static str {
    if shell_analysis_mutates_artifacts(analysis) {
        "mutation"
    } else if analysis.has_parse_error || analysis.has_dynamic_interpreter {
        "unknown"
    } else if shell_analysis_has_command(analysis, "cargo", Some("test"))
        || ["npm", "pnpm", "yarn", "bun"]
            .iter()
            .any(|tool| shell_analysis_has_command(analysis, tool, Some("test")))
        || ["pytest", "vitest", "jest"]
            .iter()
            .any(|tool| shell_analysis_has_command(analysis, tool, None))
    {
        "test"
    } else if shell_analysis_has_command(analysis, "tsc", None)
        || analysis.commands.iter().any(|command| {
            effective_shell_command(command).is_some_and(|(tool, arguments)| {
                matches!(tool.as_str(), "npm" | "pnpm" | "yarn" | "bun")
                    && arguments
                        .windows(2)
                        .any(|pair| pair == ["run", "typecheck"])
            })
        })
    {
        "typecheck"
    } else if shell_analysis_has_command(analysis, "cargo", Some("clippy"))
        || analysis.commands.iter().any(|command| {
            effective_shell_command(command).is_some_and(|(tool, arguments)| {
                matches!(tool.as_str(), "eslint" | "stylelint")
                    || (matches!(tool.as_str(), "npm" | "pnpm" | "yarn" | "bun")
                        && arguments.windows(2).any(|pair| pair == ["run", "lint"]))
            })
        })
    {
        "lint"
    } else if shell_analysis_has_command(analysis, "cargo", Some("check"))
        || shell_analysis_has_command(analysis, "cargo", Some("build"))
        || analysis.commands.iter().any(|command| {
            effective_shell_command(command).is_some_and(|(tool, arguments)| {
                matches!(tool.as_str(), "npm" | "pnpm" | "yarn" | "bun")
                    && arguments.windows(2).any(|pair| pair == ["run", "build"])
            })
        })
    {
        "build"
    } else if shell_analysis_has_command(analysis, "git", None) {
        "git"
    } else if ["rg", "grep", "ag", "ack", "find", "fd", "locate"]
        .iter()
        .any(|tool| shell_analysis_has_command(analysis, tool, None))
    {
        "search"
    } else if [
        "ls", "tree", "du", "pwd", "cat", "head", "tail", "sed", "awk", "jq", "wc",
    ]
    .iter()
    .any(|tool| shell_analysis_has_command(analysis, tool, None))
    {
        "read"
    } else if ["vite", "next", "webpack", "serve"]
        .iter()
        .any(|tool| shell_analysis_has_command(analysis, tool, None))
        || analysis.commands.iter().any(|command| {
            effective_shell_command(command).is_some_and(|(tool, arguments)| {
                matches!(tool.as_str(), "npm" | "pnpm" | "yarn" | "bun")
                    && arguments.windows(2).any(|pair| {
                        pair == ["run", "dev"]
                            || pair == ["run", "serve"]
                            || pair == ["run", "watch"]
                    })
            })
        })
    {
        "server"
    } else {
        "unknown"
    }
}

fn shell_analysis_mutates_artifacts(analysis: &ShellAstAnalysis) -> bool {
    if analysis.has_write_redirect || shell_analysis_invokes_apply_patch(analysis) {
        return true;
    }
    analysis.commands.iter().any(|command| {
        let Some((executable, arguments)) = effective_shell_command(command) else {
            return false;
        };
        if matches!(
            executable.as_str(),
            "cp" | "mv"
                | "mkdir"
                | "touch"
                | "rm"
                | "rmdir"
                | "unlink"
                | "truncate"
                | "dd"
                | "tee"
                | "rustfmt"
        ) {
            return true;
        }
        if executable == "sed"
            && arguments
                .iter()
                .any(|argument| argument == "-i" || argument.starts_with("-i"))
        {
            return true;
        }
        if executable == "perl"
            && arguments.iter().any(|argument| {
                argument.starts_with('-')
                    && argument
                        .trim_start_matches('-')
                        .chars()
                        .any(|flag| flag == 'i')
            })
        {
            return true;
        }
        if executable == "git"
            && !(arguments.first().is_some_and(|a| a == "stash")
                && arguments.get(1).is_some_and(|a| a == "list" || a == "show")
                && !arguments.iter().any(|arg| arg.starts_with("--output")))
            && arguments.first().is_some_and(|subcommand| {
                matches!(
                    subcommand.as_str(),
                    "add"
                        | "am"
                        | "apply"
                        | "checkout"
                        | "cherry-pick"
                        | "clean"
                        | "commit"
                        | "merge"
                        | "mv"
                        | "rebase"
                        | "reset"
                        | "restore"
                        | "revert"
                        | "rm"
                        | "stash"
                )
            })
        {
            return true;
        }
        if matches!(
            executable.as_str(),
            "npm" | "pnpm" | "yarn" | "bun" | "cargo"
        ) && arguments.first().is_some_and(|subcommand| {
            matches!(
                subcommand.as_str(),
                "add" | "install" | "i" | "ci" | "create" | "init" | "new" | "remove" | "uninstall" | "update"
            ) || (executable == "cargo"
                && subcommand == "fmt"
                && !arguments.iter().any(|argument| argument == "--check"))
        }) {
            return true;
        }
        (executable == "prettier" && shell_command_has_argument(command, "--write"))
            || (executable == "eslint" && shell_command_has_argument(command, "--fix"))
    })
}

fn shell_analysis_requires_permission(analysis: &ShellAstAnalysis) -> bool {
    if analysis.has_parse_error || analysis.has_dynamic_interpreter {
        return true;
    }
    analysis.commands.iter().any(|command| {
        let Some((executable, arguments)) = effective_shell_command(command) else {
            return true;
        };
        if command.executable.as_deref() == Some("sudo")
            || matches!(
                executable.as_str(),
                "rm" | "rmdir"
                    | "unlink"
                    | "shutdown"
                    | "reboot"
                    | "halt"
                    | "dd"
                    | "mkfs"
                    | "diskutil"
                    | "chmod"
                    | "chown"
                    | "apply_patch"
            )
        {
            return true;
        }
        if executable == "git"
            && arguments.first().is_some_and(|subcommand| {
                matches!(
                    subcommand.as_str(),
                    "reset" | "clean" | "checkout" | "restore"
                )
            })
        {
            return true;
        }
        matches!(
            executable.as_str(),
            "npm" | "pnpm" | "yarn" | "bun" | "cargo"
        ) && arguments
            .first()
            .is_some_and(|subcommand| matches!(subcommand.as_str(), "add" | "install" | "update"))
    })
}

pub(crate) fn shell_command_requires_permission(command: &str) -> bool {
    shell_analysis_requires_permission(&analyze_shell_command(command))
}

pub(crate) fn apply_allowed_env(input: &Value, command: &mut Command) {
    let Some(env_object) = input.get("env").and_then(Value::as_object) else {
        return;
    };
    let allowlist = input
        .get("envAllowlist")
        .and_then(Value::as_array)
        .map(|values| {
            values
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect::<HashSet<_>>()
        })
        .unwrap_or_default();
    for (key, value) in env_object {
        if !allowlist.contains(key) || !is_safe_env_key(key) {
            continue;
        }
        if let Some(value) = value.as_str() {
            command.env(key, value);
        }
    }
}

pub(crate) fn is_safe_env_key(key: &str) -> bool {
    !key.is_empty()
        && key.chars().all(|character| {
            character.is_ascii_uppercase() || character.is_ascii_digit() || character == '_'
        })
}

#[cfg(windows)]
fn unknown_helper_result() -> NativeToolResult {
    Err(NativeToolFailure::new(
        "execution_unknown",
        "The elevated command may have run but its result was lost.",
        "Verify the outcome before retrying.",
    ))
}

/// Windows only: attempt to execute a command through the elevated helper's
/// named pipe.  Returns `Some(result)` if the helper handled the command (or
/// returned an error), or `None` if the pipe is unreachable and the caller
/// should fall back to local (non-elevated) execution.
#[cfg(windows)]
#[allow(clippy::too_many_arguments)]
fn try_execute_via_elevated_helper(
    session_id: &str,
    turn_id: &str,
    tool_call_id: &str,
    command: &str,
    cwd: &ShellCwd,
    timeout_ms: u64,
    max_output: usize,
    input: &Value,
    command_kind: &str,
    pipe_name: &str,
) -> Option<NativeToolResult> {
    use std::io::{BufRead, BufReader, Write};

    let request = json!({
        "command": command,
        "shell": input["shell"],
        "powershell": input["shell"] == "powershell",
        "cwd": cwd.absolute.to_string_lossy(),
        "timeoutMs": timeout_ms,
    });
    let request_json = match serde_json::to_string(&request) {
        Ok(s) => s,
        Err(_) => return None,
    };

    // Open the named pipe with a brief retry window — the helper may be
    // between pipe instances when we try to connect.
    let file = {
        let deadline = Instant::now() + Duration::from_secs(2);
        loop {
            match std::fs::OpenOptions::new()
                .read(true)
                .write(true)
                .open(pipe_name)
            {
                Ok(f) => break f,
                Err(_) => {
                    if Instant::now() >= deadline {
                        return None;
                    }
                    std::thread::sleep(Duration::from_millis(50));
                }
            }
        }
    };

    // Write the request line.
    let mut file = file;
    if file
        .write_all(format!("{request_json}\n").as_bytes())
        .is_err()
    {
        return Some(unknown_helper_result());
    }
    if file.flush().is_err() {
        return Some(unknown_helper_result());
    }

    // Read the response line (synchronous — the helper enforces its own timeout).
    let mut reader = BufReader::new(file);
    let mut line = String::new();
    if reader.read_line(&mut line).is_err() {
        return Some(unknown_helper_result());
    }

    let response: Value = match serde_json::from_str(line.trim()) {
        Ok(v) => v,
        Err(_) => return Some(unknown_helper_result()),
    };

    let exit_code = response.get("exitCode").and_then(Value::as_i64);
    let stdout_raw = response.get("stdout").and_then(Value::as_str).unwrap_or("");
    let stderr_raw = response.get("stderr").and_then(Value::as_str).unwrap_or("");
    let timed_out = response
        .get("timedOut")
        .and_then(Value::as_bool)
        .unwrap_or(false);

    let explicit_cap = input.get("maxOutputBytes").is_some();
    let (mut stdout_text, stdout_truncated) = cap_output_text(stdout_raw, max_output, explicit_cap);
    let (mut stderr_text, stderr_truncated) = cap_output_text(stderr_raw, max_output, explicit_cap);

    let stdout_ref = (!stdout_raw.is_empty())
        .then(|| {
            write_tool_artifact_with_kind(
                session_id,
                turn_id,
                &format!("{tool_call_id}-stdout"),
                ToolArtifactKind::Stdout,
                stdout_raw,
            )
        })
        .flatten();
    let stderr_ref = (!stderr_raw.is_empty())
        .then(|| {
            write_tool_artifact_with_kind(
                session_id,
                turn_id,
                &format!("{tool_call_id}-stderr"),
                ToolArtifactKind::Stderr,
                stderr_raw,
            )
        })
        .flatten();
    stdout_text.push_str(&full_output_notice(stdout_ref.as_ref(), stdout_truncated));
    stderr_text.push_str(&full_output_notice(stderr_ref.as_ref(), stderr_truncated));

    let description = value_string(input, "description").unwrap_or_default();
    let content = format!(
        "command: {}\ndescription: {}\ncwd: {}\nkind: {}\nexitCode: {:?}\ntimedOut: {}\nprocessGroupTerminated: false\noutputCollectionTimedOut: false\n\nstdout:\n{}\n\nstderr:\n{}",
        command,
        description,
        cwd.display,
        command_kind,
        exit_code,
        timed_out,
        stdout_text,
        stderr_text,
    );

    let success = exit_code == Some(0) && !timed_out;
    Some(Ok(NativeToolSuccess {
        content,
        raw: json!({
            "command": command,
            "cwd": cwd.display,
            "exitCode": exit_code,
            "success": success,
            "timedOut": timed_out,
            "commandKind": command_kind,
            "description": description,
            "stdout": stdout_text,
            "stderr": stderr_text,
            "stdoutTruncated": stdout_truncated,
            "stderrTruncated": stderr_truncated,
            "stdoutBytes": stdout_raw.len(),
            "stderrBytes": stderr_raw.len(),
            "processGroupTerminated": false,
            "stdoutRef": stdout_ref,
            "stderrRef": stderr_ref,
            "activityKind": "shell",
            "rendererHint": "shell",
        }),
        recommended_next_action: if timed_out {
            Some(
                "Use a narrower command, increase timeoutMs, or use write_stdin to start a background terminal for long-running work."
                    .to_string(),
            )
        } else if success {
            None
        } else {
            Some(command_failure_hint(&stdout_text).to_string())
        },
    }))
}

/// Keeps the start and the real end of a byte stream. The middle is replaced
/// with an omission line once `limit` is exceeded, matching Codex's head/tail
/// command output. The marker is outside the byte budget.
struct HeadTailBytes {
    head: Vec<u8>,
    tail: VecDeque<u8>,
    omitted: usize,
    head_budget: usize,
    tail_budget: usize,
    artifact: Option<artifact::ToolArtifactStream>,
}

impl HeadTailBytes {
    fn new(limit: usize) -> Self {
        let head_budget = limit / 2;
        Self {
            head: Vec::new(),
            tail: VecDeque::new(),
            omitted: 0,
            head_budget,
            tail_budget: limit.saturating_sub(head_budget),
            artifact: None,
        }
    }

    /// Explicit per-call byte cap from the model: keep the first `limit`
    /// bytes only (head/tail split is reserved for the default budget).
    fn head_only(limit: usize) -> Self {
        Self {
            head: Vec::new(),
            tail: VecDeque::new(),
            omitted: 0,
            head_budget: limit,
            tail_budget: 0,
            artifact: None,
        }
    }

    fn push(&mut self, chunk: &[u8]) {
        if let Some(artifact) = self.artifact.as_mut() {
            artifact.push(chunk);
        }
        let chunk = self.fill_head(chunk);
        self.push_tail(chunk);
    }

    fn fill_head<'a>(&mut self, chunk: &'a [u8]) -> &'a [u8] {
        let remaining = self.head_budget.saturating_sub(self.head.len());
        let (head, rest) = chunk.split_at_checked(remaining).unwrap_or((chunk, &[]));
        self.head.extend_from_slice(head);
        rest
    }

    fn push_tail(&mut self, chunk: &[u8]) {
        let remaining = self.tail_budget.saturating_sub(self.tail.len());
        let excess = chunk.len().saturating_sub(remaining);
        self.omitted = self.omitted.saturating_add(excess);
        let chunk = match excess.checked_sub(self.tail.len()) {
            None => {
                self.tail.drain(..excess);
                chunk
            }
            Some(skip) => {
                self.tail.clear();
                &chunk[skip..]
            }
        };
        self.tail.extend(chunk);
    }

    fn snapshot(&self) -> LimitedOutput {
        let retained = self.head.len() + self.tail.len();
        let total_bytes = retained + self.omitted;
        if self.omitted == 0 {
            // Nothing was cut, so the buffer is byte-identical to the stream;
            // a trailing partial character (process died mid-write)
            // legitimately renders as a replacement character.
            return LimitedOutput {
                text: String::from_utf8_lossy(
                    &self
                        .head
                        .iter()
                        .chain(self.tail.iter())
                        .copied()
                        .collect::<Vec<_>>(),
                )
                .into_owned(),
                truncated: false,
                total_bytes,
                timed_out: false,
            };
        }
        // Budget cuts land on raw byte offsets and can split a multi-byte
        // UTF-8 character (zed walks back to a char boundary for the same
        // reason). Adjust both cut points so lossy conversion never emits a
        // replacement character at a truncation boundary, counting the
        // skipped fragments into the omitted total.
        let head_end = self.utf8_boundary_back(self.head.len());
        let tail: Vec<u8> = self.tail.iter().copied().collect();
        let mut tail_start = 0;
        while tail_start < tail.len() && tail[tail_start] & 0xC0 == 0x80 {
            tail_start += 1;
        }
        let omitted = self.omitted + (self.head.len() - head_end) + tail_start;
        let text = format!(
            "{}\n... {} bytes omitted ...\n{}",
            String::from_utf8_lossy(&self.head[..head_end]),
            omitted,
            String::from_utf8_lossy(&tail[tail_start..]),
        );
        LimitedOutput {
            text,
            truncated: true,
            total_bytes,
            timed_out: false,
        }
    }

    /// Largest index `<= end` that is a UTF-8 character boundary in the head
    /// buffer. A boundary is any position whose byte is not a UTF-8
    /// continuation byte (`[u8]` has no `is_char_boundary` of its own); the
    /// buffer end itself is always a boundary.
    fn utf8_boundary_back(&self, end: usize) -> usize {
        let mut index = end.min(self.head.len());
        if index == self.head.len() {
            // The final byte can itself be an incomplete codepoint. There is
            // no next byte in this bounded buffer to test for continuation.
            if let Err(error) = std::str::from_utf8(&self.head)
                && error.error_len().is_none()
            {
                return error.valid_up_to();
            }
        }
        while index > 0 && index < self.head.len() && self.head[index] & 0xC0 == 0x80 {
            index -= 1;
        }
        index
    }
}

#[cfg(target_os = "windows")]
fn cap_output_text(text: &str, max_bytes: usize, explicit_cap: bool) -> (String, bool) {
    let mut buffer = if explicit_cap {
        HeadTailBytes::head_only(max_bytes)
    } else {
        HeadTailBytes::new(max_bytes)
    };
    buffer.push(text.as_bytes());
    let snapshot = buffer.snapshot();
    (snapshot.text, snapshot.truncated)
}

#[cfg(test)]
mod mutation_tests {
    use super::*;

    #[test]
    fn output_below_the_budget_keeps_both_halves() {
        let mut buffer = HeadTailBytes::new(20);
        buffer.push(b"123456789012345");
        let snapshot = buffer.snapshot();
        assert_eq!(snapshot.text, "123456789012345");
        assert!(!snapshot.truncated);
    }

    #[test]
    fn explicit_output_cap_announces_omissions_at_utf8_boundaries() {
        let mut buffer = HeadTailBytes::head_only(4);
        buffer.push("中中文".as_bytes());
        let snapshot = buffer.snapshot();
        assert!(snapshot.text.starts_with("中\n"));
        assert!(snapshot.text.contains("6 bytes omitted"));
        assert!(!snapshot.text.contains('\u{FFFD}'));
    }

    #[test]
    fn head_tail_output_keeps_the_real_command_end() {
        let mut buffer = HeadTailBytes::new(20);
        buffer.push(b"HEAD-START-");
        buffer.push(b"middle-middle-middle");
        buffer.push(b"-TAIL-END");
        let snapshot = buffer.snapshot();
        assert!(snapshot.truncated);
        assert!(snapshot.text.contains("HEAD-START"));
        assert!(snapshot.text.contains("TAIL-END"));
        assert!(snapshot.text.contains("bytes omitted"));
        assert!(!snapshot.text.contains("middle-middle-middle"));
        assert!(snapshot.total_bytes > 20);
    }

    #[test]
    fn shell_mutation_classification_covers_common_write_bypasses() {
        for command in [
            "sed -i '' 's/old/new/' index.html",
            "perl -pi -e 's/old/new/' index.html",
            "printf '<h1>Hi</h1>' > index.html",
            "cat template.html | tee index.html",
            "cargo fmt",
            "pnpm install",
            "sed -n '1,5p' index.html && rm index.html",
        ] {
            assert_eq!(
                classify_shell_command(command),
                "mutation",
                "command should be gated: {command}"
            );
        }
    }

    #[test]
    fn dynamic_interpreter_inspection_is_plan_gated_fail_closed() {
        // codex/opencode treat dynamic interpreters as opaque: payloads are
        // never parsed, so inspection-looking scripts stay plan-gated and the
        // agent inspects with plain read commands during plan phases.
        for command in [
            "python3 -c 'print(1)'",
            "ls && python3 -c 'from pathlib import Path; print(Path(\"index.html\").read_text())'",
            "node -e \"console.log(1)\"",
        ] {
            let analysis = analyze_shell_command(command);
            assert!(
                shell_requires_plan_mutation_gate(&analysis),
                "dynamic interpreter should be plan-gated (opaque, cannot prove read-only): {command}"
            );
        }
        assert!(shell_requires_plan_mutation_gate(&analyze_shell_command(
            "printf '<h1>Hi</h1>' > index.html"
        )));
    }

    #[test]
    fn dynamic_interpreter_code_is_unknown_and_permission_gated() {
        for command in [
            "python -c \"from pathlib import Path; Path('index.html').write_text('x')\"",
            "node -e \"require('fs').writeFileSync('index.html', 'x')\"",
        ] {
            assert_eq!(classify_shell_command(command), "unknown");
            assert!(shell_command_requires_permission(command));
        }
    }

    #[test]
    fn shell_read_and_verification_commands_remain_non_mutating() {
        for command in [
            "sed -n '1,40p' index.html",
            "git config --global --list >/dev/null 2>&1 || true",
            "cargo fmt --check",
            "cargo test -p lyra-agent-runtime quality_gate --lib",
            "python3 -c 'print(1)'",
            "ls index.html && python3 -c 'from pathlib import Path; print(Path(\"index.html\").read_text())'",
        ] {
            assert_ne!(
                classify_shell_command(command),
                "mutation",
                "read-only command should not be gated as a mutation: {command}"
            );
        }
    }

    #[test]
    fn parked_receipts_are_once_only_and_cannot_wake_a_finished_turn() {
        let key = "turn-receipt-test";
        for pid in 1..=3 {
            foreground_shells()
                .lock()
                .unwrap()
                .entry(key.into())
                .or_default()
                .running
                .insert(pid, CancellationToken::new());
        }
        finish_job(key, 2, Some("two".into()));
        finish_job(key, 1, Some("one".into()));
        assert_eq!(shell_receipts(key).0, ["two", "one"]);
        assert!(shell_receipts(key).0.is_empty());
        finish_foreground_shells(key);
        finish_job(key, 3, Some("late".into()));
        assert!(shell_receipts(key).0.is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn direct_windows_shell_preserves_script() {
        let script = r#"$os = 'Windows'; $cs = 42; 1,2 | ForEach-Object { "$os $cs $_ 中文" }"#;
        let output = crate::native_backend::windows_command("powershell", script)
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
        assert_eq!(
            String::from_utf8(output.stdout)
                .unwrap()
                .lines()
                .collect::<Vec<_>>(),
            ["Windows 42 1 中文", "Windows 42 2 中文"]
        );
        assert!(shell_input_requires_permission(
            &json!({"shell":"powershell","command":"echo x"})
        ));
    }

    #[cfg(windows)]
    #[test]
    fn windows_shell_reports_suppressed_errors_without_masking_exit() {
        let run = |script| {
            crate::native_backend::windows_command("powershell", script)
                .output()
                .unwrap()
        };
        let out = run(
            "'kept'; Get-Item -LiteralPath 'Z:\\lyra-missing-f99113' -ErrorAction SilentlyContinue",
        );
        assert_eq!(out.status.code(), Some(1));
        assert!(String::from_utf8_lossy(&out.stdout).contains("kept"));
        let stderr = String::from_utf8_lossy(&out.stderr);
        assert!(stderr.contains("Last PowerShell error"));
        assert!(
            stderr.contains("Get-Item at script line 1, column"),
            "{stderr}"
        );
        assert!(command_failure_hint("kept").contains("partial"));
        assert!(!command_failure_hint(" ").contains("partial"));
        assert_eq!(run("exit 17").status.code(), Some(17));
        assert!(run("cmd /c exit 3; 'recovered'").status.success());
    }

    #[cfg(windows)]
    #[test]
    fn windows_shell_paths_are_unambiguous() {
        assert_eq!(posix_to_windows("/c/work"), r"C:\work");
        assert_eq!(posix_to_windows("/cygdrive/d/work"), r"D:\work");
        assert_eq!(posix_to_windows("/config/home"), r"\config\home");
    }

    #[test]
    fn command_schema_matches_the_executing_shell() {
        let block = shell_context_block();
        let schema = crate::native_backend::codex_code_model_tools()
            .into_iter()
            .find(|t| t["function"]["name"] == "exec_command")
            .unwrap();
        let description = schema["function"]["description"].as_str().unwrap();
        assert!(description.contains(block["shell"].as_str().unwrap()));
        assert!(description.contains(block["syntaxHint"].as_str().unwrap()));
        assert_eq!(
            schema["function"]["parameters"]["properties"]["shell"].is_object(),
            cfg!(windows)
        );
    }

    #[test]
    fn occupancy_wait_parks_like_claude_and_promotes_like_hermes() {
        assert_eq!(
            occupancy_wait(Duration::from_millis(80)),
            Duration::from_millis(80)
        );
        assert_eq!(
            occupancy_wait(Duration::from_millis(EXEC_OCCUPANCY_CAP_MS)),
            Duration::from_millis(EXEC_OCCUPANCY_CAP_MS)
        );
        assert_eq!(
            occupancy_wait(Duration::from_millis(EXEC_OCCUPANCY_CAP_MS + 1)),
            Duration::from_millis(EXEC_OCCUPANCY_CAP_MS)
        );
        assert_eq!(
            occupancy_wait(Duration::from_millis(180_000)),
            Duration::from_millis(EXEC_OCCUPANCY_CAP_MS)
        );
        assert_eq!(
            occupancy_wait(Duration::from_millis(EXEC_PROMOTE_PREDICTION_MS)),
            Duration::from_millis(EXEC_OCCUPANCY_CAP_MS)
        );
        assert_eq!(
            occupancy_wait(Duration::from_millis(EXEC_PROMOTE_PREDICTION_MS + 1)),
            Duration::from_millis(EXEC_PROMOTE_START_CONFIRM_MS)
        );
    }

    #[test]
    fn long_lived_commands_are_detected_before_exec_waits() {
        for command in [
            "npm run dev",
            "pnpm dev",
            "python3 -m http.server 8888",
            "cargo watch -x test",
            "docker compose up",
            "tail -f logs/app.log",
            "next dev",
        ] {
            assert!(
                shell_command_is_long_lived(&analyze_shell_command(command)),
                "should not wait on {command}"
            );
        }
        for command in [
            "git clone https://example.com/repo.git",
            "npm test",
            "cargo build",
            "python3 -c 'print(1)'",
            "docker compose up -d",
            "tail -n 20 logs/app.log",
            "python3 -m http.server 8888 &",
            "python3 -m http.server 8001 --bind 127.0.0.1 >/tmp/lyra-web-test.log 2>&1 & SRV=$!; sleep 1; curl -fsS http://127.0.0.1:8001/; kill $SRV",
        ] {
            assert!(
                !shell_command_is_long_lived(&analyze_shell_command(command)),
                "should wait for {command} to exit"
            );
        }
    }
}

#[cfg(test)]
#[test]
fn shell_pipeline_reports_failed_producer() {
    #[cfg(windows)]
    if detect_windows_shell() != ShellKind::GitBash {
        return;
    }
    #[cfg(not(windows))]
    if !Path::new("/bin/bash").is_file() {
        return;
    }
    for (cmd, ok) in [
        ("set -o pipefail; false | cat", false),
        ("printf ok | cat", true),
    ] {
        let output = shell_command_builder(cmd).into_std().output().unwrap();
        assert_eq!(output.status.success(), ok);
    }
}

#[test]
fn interaction_exec_handles_belong_to_one_turn() {
    let turn = "test-exec-owner";
    let token = CancellationToken::new();
    {
        let mut all = foreground_shells().lock().unwrap();
        let jobs = all.entry(turn.into()).or_default();
        jobs.handles.insert(42, ("s".into(), "call".into()));
        jobs.running.insert(42, token.clone());
    }
    let input = json!({"sessionId":"call", "data":"\u{3}"});
    assert!(interrupt_exec("other", turn, &input).is_none());
    assert!(!token.is_cancelled());
    assert_eq!(interrupt_exec("s", turn, &input).unwrap()["ok"], true);
    assert!(token.is_cancelled());
    finish_job(turn, 42, None);
    assert!(exec_handles("s", turn).is_empty());
    assert!(shell_requires_plan_mutation_gate(&analyze_shell_command("npm create vite@latest .")));
}
