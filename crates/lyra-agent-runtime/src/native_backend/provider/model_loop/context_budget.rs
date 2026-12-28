//! Model-window budgets and atomic local compaction. Every removed payload
//! has a real artifact; provider-message IDs are never advertised as session IDs.
use super::*;

const KEEP_RECENT_TOOL_RESULTS: usize = 10;

pub(super) struct ContextBudget {
    micro: usize,
    midturn: usize,
}
impl ContextBudget {
    fn for_request(request: &ModelRequest) -> Self {
        let context = request
            .capabilities
            .context_window
            .filter(|size| *size > 0)
            .unwrap_or(crate::retention_policy::DEFAULT_RETENTION_CONTEXT_TOKENS);
        let reserved = (context / 10).max(4096.min(context / 4)).min(20_000);
        let tool_tokens =
            estimate_tokens(&serde_json::to_string(&request.tools).unwrap_or_default());
        let available = context
            .saturating_sub(reserved)
            .saturating_sub(tool_tokens)
            .max(1);
        Self {
            micro: available.saturating_mul(4) / 5,
            midturn: available.saturating_mul(9) / 10,
        }
    }
}

pub(super) async fn compact(
    session_id: &str,
    turn_id: &str,
    request: &ModelRequest,
    messages: &mut Vec<Value>,
    worker: bool,
    cancellation: &CancellationToken,
    observations: &mut ModelLoopObservations,
) -> bool {
    let mut budget = ContextBudget::for_request(request);
    // Long tool loops grow with the generated arguments too. Leave ordinary
    // long documents alone. Compact in batches to retain stable cache prefixes.
    if messages
        .iter()
        .filter(|m| {
            m["openaiResponsesShadow"] != true
                && (m["role"] == "tool" || m["type"] == "function_call_output")
        })
        .take(32)
        .count()
        == 32
    {
        budget.micro = budget.micro.min(96_000);
        budget.midturn = budget.midturn.min(120_000);
    }
    let before = estimate_messages_tokens(messages);
    let (limit, keep) = history_policy(worker);
    if before <= budget.micro && !over_budget(messages, limit) {
        return false;
    }
    let mut archive = |items: &[Value]| -> Option<String> {
        let mut records = String::new();
        for item in items {
            records.push_str(&serde_json::to_string(item).ok()?);
            records.push('\n');
        }
        let reference = write_tool_artifact_with_kind(
            session_id,
            turn_id,
            "context-compaction",
            ToolArtifactKind::ToolOutput,
            &records,
        )?;
        reference["path"].as_str().map(str::to_string)
    };
    let mut cleared = micro_compact_messages(messages, keep, &mut archive);
    if estimate_messages_tokens(messages) > budget.midturn {
        // A single recent result can exceed a small model's entire window.
        // Keep its call/result identity and a useful excerpt plus a real archive.
        cleared += micro_compact_messages(messages, 0, &mut archive);
    }
    let midturn = midturn_compact_messages(messages, budget.midturn, &mut archive);
    if midturn.is_some() {
        if let Some(index) = messages
            .iter()
            .position(|m| m["lyraPendingSummary"] == true)
        {
            let mut marker = messages[index].take();
            let input = marker["lyraSource"].take();
            let prompt = [
                json!({"role":"system","content":crate::native_backend::memory_compress::HANDOFF}),
                json!({"role":"user","content":input}),
            ];
            // Internal model calls must never own a chat stream or commit assistant blocks.
            let step = format!("context-compress-{}", uuid::Uuid::new_v4());
            let progress = |status, after| {
                crate::native_backend::activity::record_compression_step(
                    session_id,
                    turn_id,
                    &step,
                    status,
                    Some(before),
                    after,
                )
            };
            progress("running", None);
            let answer = call_model_once_non_streaming_checked_async(
                session_id,
                turn_id,
                &request.provider,
                &request.model,
                &prompt,
                &[],
                &ModelToolChoice::None,
                cancellation,
            )
            .await;
            let summary = answer
                .ok()
                .and_then(|reply| {
                    observations.observe(&reply);
                    reply.content.filter(|t| !t.trim().is_empty())
                })
                .unwrap_or_else(|| {
                    tool_protocol::clip_chars_head_tail(
                        input.as_str().unwrap_or_default(),
                        4096,
                        "...",
                    )
                    .to_string()
                });
            marker["content"] = json!(format!(
                "{}\n{}",
                marker["content"].as_str().unwrap_or_default(),
                summary
            ));
            messages[index] = json!({"role":"system","content":marker["content"]});
            progress("completed", Some(estimate_messages_tokens(messages)));
        }
    }
    if cleared > 0 || midturn.is_some() {
        emit_context_trimmed(
            session_id,
            json!({
                "reason": "model_window_compaction", "clearedToolResults": cleared,
                "tokensBefore": before, "tokensAfter": estimate_messages_tokens(messages),
                "contextWindow": request.capabilities.context_window, "midturnThreshold": budget.midturn,
            }),
        );
        return true;
    }
    false
}

// A provider round may contain only one result. Apply the same aggregate
// budget across rounds without shrinking the model's usable document window.
fn history_policy(worker: bool) -> (usize, usize) {
    let divisor = if worker { 4 } else { 2 };
    (
        tools::TURN_TOOL_OUTPUT_BUDGET_CHARS / divisor,
        KEEP_RECENT_TOOL_RESULTS / divisor,
    )
}

fn over_budget(messages: &[Value], mut remaining: usize) -> bool {
    for message in messages
        .iter()
        .rev()
        .filter(|m| m["openaiResponsesShadow"] != true)
    {
        for id in tool_exchange_ids(message, true) {
            if result_was_archived(message, id) {
                continue;
            }
            let Some(value) = result_content(message, id) else {
                continue;
            };
            let bytes = value
                .as_str()
                .map_or_else(|| value.to_string().len(), str::len);
            if bytes > remaining {
                return true;
            }
            remaining -= bytes;
        }
    }
    false
}

// The transcript and workspace snapshots keep the full diff. The caller
// already supplied its contents. Never abbreviate an error or diagnostic.
pub(super) fn compact_write_receipt(name: &str, text: &mut String) {
    if matches!(
        name,
        "write_file" | "edit_file" | "file_write" | "file_edit"
    ) && (text.starts_with("Wrote ") || text.starts_with("Applied "))
        && let Some((receipt, diff)) = text.split_once("\n--- ")
        && !receipt.contains('\n')
        && diff.contains("\n+++ ")
        && diff.contains("\n@@ ")
    {
        text.truncate(receipt.len());
    }
}

fn is_compactable_tool_name(name: &str) -> bool {
    matches!(
        name,
        tools::EXEC_COMMAND_MODEL_TOOL
            | tools::WRITE_STDIN_MODEL_TOOL
            | "write_file"
            | "edit_file"
            | "read_file"
            | "file_read"
            | "file_list"
            | "glob"
            | "file_glob"
            | "grep"
            | "project_search"
            | "code_search_text"
            | "code_search_symbol"
            | "code_graph_expand"
            | "lsp_query"
            | "web_search"
            | "web_fetch"
            | "lyra_lumen"
    )
}

fn micro_compact_messages(
    messages: &mut [Value],
    keep_recent: usize,
    archive: &mut impl FnMut(&[Value]) -> Option<String>,
) -> usize {
    let mut names = HashMap::new();
    for message in messages.iter() {
        if let Some(calls) = message.get("tool_calls").and_then(Value::as_array) {
            for call in calls {
                if let (Some(id), Some(name)) = (
                    call["id"].as_str(),
                    call.pointer("/function/name").and_then(Value::as_str),
                ) {
                    names.insert(id.to_string(), name.to_string());
                }
            }
        }
        if message["type"] == "function_call" {
            if let (Some(id), Some(name)) =
                (openai_replay_call_id(message), message["name"].as_str())
            {
                names.insert(id.to_string(), name.to_string());
            }
        }
        if let Some(blocks) = message["content"].as_array() {
            for block in blocks.iter().filter(|block| block["type"] == "tool_use") {
                if let (Some(id), Some(name)) = (block["id"].as_str(), block["name"].as_str()) {
                    names.insert(id.to_string(), name.to_string());
                }
            }
        }
    }
    let mut ids = Vec::new();
    let mut positions = HashMap::<String, Vec<usize>>::new();
    for (index, message) in messages.iter().enumerate() {
        for id in tool_exchange_ids(message, true) {
            if names
                .get(id)
                .is_some_and(|name| is_compactable_tool_name(name))
            {
                let list = positions.entry(id.to_string()).or_default();
                if list.is_empty() {
                    ids.push(id.to_string());
                }
                if list.last() != Some(&index) {
                    list.push(index);
                }
            }
        }
    }
    let mut cleared = 0;
    for id in ids.iter().take(ids.len().saturating_sub(keep_recent)) {
        let Some(indices) = positions.remove(id) else {
            continue;
        };
        if indices
            .iter()
            .all(|&i| result_was_archived(&messages[i], id))
        {
            continue;
        }
        if indices.iter().all(|&i| {
            result_content(&messages[i], id)
                .map(|value| value.to_string().chars().count())
                .unwrap_or(0)
                <= 1024
        }) {
            continue;
        }
        let originals = indices
            .iter()
            .filter(|&&i| messages[i]["openaiResponsesShadow"] != true)
            .map(|&i| messages[i].clone())
            .collect::<Vec<_>>();
        if originals.is_empty() {
            continue;
        }
        let Some(path) = archive(&originals) else {
            continue;
        };
        for index in indices {
            let original = result_content(&messages[index], id)
                .cloned()
                .unwrap_or(Value::Null);
            let text = original
                .as_str()
                .map(str::to_string)
                .unwrap_or_else(|| original.to_string());
            let excerpt = tool_protocol::clip_chars_head_tail(&text, 1024, "[excerpt truncated]");
            let marker = json!(format!(
                "[Old tool result content cleared; full original result: {path}. Read this artifact with read_file.]\n{excerpt}"
            ));
            if let Some(blocks) = messages[index]["content"].as_array_mut() {
                for block in blocks
                    .iter_mut()
                    .filter(|block| block["type"] == "tool_result" && block["tool_use_id"] == *id)
                {
                    block["content"] = marker.clone();
                }
            } else {
                let key = if messages[index]["type"] == "function_call_output" {
                    "output"
                } else {
                    "content"
                };
                messages[index][key] = marker;
            }
        }
        cleared += 1;
    }
    cleared
}

fn result_content<'a>(message: &'a Value, id: &str) -> Option<&'a Value> {
    if let Some(blocks) = message["content"].as_array() {
        blocks
            .iter()
            .find(|block| block["type"] == "tool_result" && block["tool_use_id"] == id)
            .and_then(|block| block.get("content"))
    } else {
        message.get("output").or_else(|| message.get("content"))
    }
}

fn result_was_archived(message: &Value, id: &str) -> bool {
    let content = if let Some(blocks) = message["content"].as_array() {
        blocks
            .iter()
            .find(|block| block["type"] == "tool_result" && block["tool_use_id"] == id)
            .and_then(|block| block["content"].as_str())
    } else {
        message
            .get("output")
            .or_else(|| message.get("content"))
            .and_then(Value::as_str)
    };
    content.is_some_and(|text| {
        text.starts_with("[Old tool result content cleared; full original result:")
    })
}

fn midturn_compact_messages(
    messages: &mut Vec<Value>,
    threshold: usize,
    archive: &mut impl FnMut(&[Value]) -> Option<String>,
) -> Option<(usize, usize)> {
    let before = estimate_messages_tokens(messages);
    if before <= threshold {
        return None;
    }
    let start = crate::retention_policy::head_keep_count(messages);
    let protected = threshold / 3;
    let mut retained = 0_usize;
    let mut cut = messages.len();
    for (index, message) in messages.iter().enumerate().rev() {
        let tokens = estimate_message_tokens(message);
        if retained > 0 && retained.saturating_add(tokens) > protected {
            break;
        }
        retained = retained.saturating_add(tokens);
        cut = index;
    }
    let end = atomic_compress_end(messages, cut);
    if end <= start {
        return None;
    }
    let records = messages[start..end]
        .iter()
        .filter(|m| m["openaiResponsesShadow"] != true)
        .cloned()
        .collect::<Vec<_>>();
    let path = archive(&records)?;
    let goal = messages.iter().rposition(|m| {
        m["role"] == "user"
            && m["lyraCommandReceipt"] != true
            && !m["content"]
                .as_array()
                .is_some_and(|blocks| blocks.iter().any(|b| b["type"] == "tool_result"))
    });
    // Like Pi, update the last handoff with the new transcript. The request
    // often lives in the protected prefix, outside the archived exchanges.
    let mut evidence = String::new();
    if let Some(index) = goal {
        let request = &messages[index]["content"];
        let text = request
            .as_str()
            .map(str::to_owned)
            .unwrap_or_else(|| request.to_string());
        evidence.push_str(&format!(
            "User request: {}\n",
            tool_protocol::clip_chars_head_tail(&text, 4096, "…")
        ));
    }
    let per_item = (threshold.saturating_mul(2) / records.len().max(1)).clamp(96, 4096);
    for (index, m) in records.iter().enumerate() {
        if index == 0
            && m["role"] == "system"
            && let Some(previous) = m["content"].as_str()
        {
            evidence.push_str(&format!("Previous summary to update:\n{previous}\n"));
            continue;
        }
        // Serialize the exchange once, retaining tool arguments alongside text.
        let record = m.to_string();
        evidence.push_str(&tool_protocol::clip_chars_head_tail(&record, per_item, "…"));
        evidence.push('\n');
    }
    let mut compacted = messages[..start].to_vec();
    compacted.push(
        json!({"role":"system","lyraPendingSummary":true,"lyraSource":evidence,
        "content":format!("Prior work (archive: {path}).")}),
    );
    if let Some(index) = goal.filter(|i| (start..end).contains(i)) {
        compacted.push(messages[index].clone());
    }
    compacted.extend_from_slice(&messages[end..]);
    let after = estimate_messages_tokens(&compacted);
    if after >= before {
        return None;
    }
    *messages = compacted;
    Some((before, after))
}

/// The retained suffix must start at an assistant exchange boundary, never at
/// one of its results. Native Responses items, chat messages (also used by the
/// Anthropic adapter), and Anthropic content blocks obey the same invariant.
fn atomic_compress_end(messages: &[Value], compress_end: usize) -> usize {
    if compress_end == 0 || compress_end >= messages.len() {
        return compress_end;
    }
    if messages[compress_end].get("type").and_then(Value::as_str) == Some("function_call") {
        let mut replay_start = compress_end;
        while replay_start > 0
            && matches!(
                messages[replay_start - 1]
                    .get("type")
                    .and_then(Value::as_str),
                Some("reasoning") | Some("function_call")
            )
        {
            replay_start -= 1;
        }
        if replay_start < compress_end {
            return atomic_compress_end(messages, replay_start);
        }
    }
    let pending_output_ids = messages[compress_end..]
        .iter()
        .flat_map(|message| tool_exchange_ids(message, true))
        .collect::<HashSet<_>>();
    let Some(mut call_start) = messages[..compress_end]
        .iter()
        .enumerate()
        .find(|(_, message)| {
            tool_exchange_ids(message, false)
                .iter()
                .any(|call_id| pending_output_ids.contains(call_id))
        })
        .map(|(index, _)| index)
    else {
        return compress_end;
    };
    while call_start > 0
        && matches!(
            messages[call_start - 1].get("type").and_then(Value::as_str),
            Some("reasoning") | Some("function_call")
        )
    {
        call_start -= 1;
    }
    atomic_compress_end(messages, call_start)
}

fn tool_exchange_ids(message: &Value, results: bool) -> Vec<&str> {
    let mut ids = Vec::new();
    let item_type = if results {
        "function_call_output"
    } else {
        "function_call"
    };
    if message.get("type").and_then(Value::as_str) == Some(item_type) {
        ids.extend(openai_replay_call_id(message));
    }
    if results && message.get("role").and_then(Value::as_str) == Some("tool") {
        ids.extend(message.get("tool_call_id").and_then(Value::as_str));
    }
    if !results && message.get("role").and_then(Value::as_str) == Some("assistant") {
        if let Some(calls) = message.get("tool_calls").and_then(Value::as_array) {
            ids.extend(
                calls
                    .iter()
                    .filter_map(|call| call.get("id").and_then(Value::as_str)),
            );
        }
    }
    if let Some(blocks) = message.get("content").and_then(Value::as_array) {
        let block_type = if results { "tool_result" } else { "tool_use" };
        let id_key = if results { "tool_use_id" } else { "id" };
        ids.extend(
            blocks
                .iter()
                .filter(|block| block.get("type").and_then(Value::as_str) == Some(block_type))
                .filter_map(|block| block.get(id_key).and_then(Value::as_str)),
        );
    }
    ids
}

fn openai_replay_call_id(message: &Value) -> Option<&str> {
    message
        .get("call_id")
        .or_else(|| message.get("id"))
        .and_then(Value::as_str)
}

#[cfg(test)]
mod replay_atomic_tests {
    use super::*;

    #[test]
    #[ignore = "local session replay, never executes recorded commands"]
    fn replay_write_receipts() {
        let file = std::env::var("LYRA_RECEIPT_TRACE").unwrap();
        let rounds: Vec<Vec<(String, String, bool)>> =
            serde_json::from_slice(&std::fs::read(file).unwrap()).unwrap();
        let mut before = 0;
        let mut after = 0;
        let mut count = 0;
        for round in rounds {
            for (name, mut content, success) in round {
                let original = content.len();
                if success {
                    compact_write_receipt(&name, &mut content);
                }
                if original > content.len() {
                    count += 1;
                    before += original;
                    after += content.len();
                }
            }
        }
        println!("Changed {count} receipts: {before} -> {after} bytes");
    }

    #[test]
    fn receipt_omits_only_successful_diff_echoes() {
        let mut diff = "Wrote x\n--- x\n+++ x\n@@ -0,0 +1 @@\n+abc".to_string();
        compact_write_receipt("read_file", &mut diff);
        assert!(diff.contains("+abc"));
        compact_write_receipt("write_file", &mut diff);
        assert_eq!(diff, "Wrote x");
    }

    #[test]
    #[ignore = "provide a local LYRA_TRACE_FIXTURE of inert tool results"]
    fn replay_tool_history() {
        let path = std::env::var("LYRA_TRACE_FIXTURE").unwrap();
        let turns: Vec<(bool, Vec<usize>, Vec<(String, String)>)> =
            serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();
        let mut cache = HashMap::<String, usize>::new();
        for (worker, rounds, calls) in turns {
            for (limit, keep) in [
                (
                    tools::TURN_TOOL_OUTPUT_BUDGET_CHARS,
                    KEEP_RECENT_TOOL_RESULTS,
                ),
                history_policy(worker),
            ] {
                let mut messages = vec![];
                let mut offset = 0;
                let mut total = 0;
                let mut elapsed = std::time::Duration::ZERO;
                let mut archived = 0;
                for count in &rounds {
                    let start = std::time::Instant::now();
                    if over_budget(&messages, limit) {
                        archived += micro_compact_messages(&mut messages, keep, &mut |_| {
                            Some("local-artifact".into())
                        });
                    }
                    elapsed += start.elapsed();
                    for m in &messages {
                        if m["role"] == "tool" {
                            let s = m["content"].as_str().unwrap();
                            total += *cache
                                .entry(s.to_owned())
                                .or_insert_with(|| estimate_tokens(s));
                        }
                    }
                    for _ in 0..*count {
                        let Some((name, content)) = calls.get(offset) else {
                            break;
                        };
                        let id = offset.to_string();
                        messages.push(json!({"role":"assistant","tool_calls":[{"id":id,"function":{"name":name}}]}));
                        messages.push(json!({"role":"tool","tool_call_id":id,"content":content}));
                        offset += 1;
                    }
                }
                println!(
                    "REPLAY {worker} {limit} {offset} {total} {archived} {}",
                    elapsed.as_micros()
                );
            }
        }
    }

    #[test]
    fn shell_history_spills_only_older_results_across_rounds() {
        let mut messages = Vec::new();
        for i in 0..12 {
            let id = format!("shell-{i}");
            messages.push(json!({"role":"assistant","tool_calls":[{"id":id,"function":{"name":"exec_command"}}]}));
            messages.push(json!({"role":"tool","tool_call_id":id,"content":"x".repeat(18000)}));
        }
        assert!(over_budget(&messages, tools::TURN_TOOL_OUTPUT_BUDGET_CHARS));
        let cleared = micro_compact_messages(&mut messages, KEEP_RECENT_TOOL_RESULTS, &mut |_| {
            Some("archive".to_string())
        });
        assert_eq!(cleared, 2);
        assert!(!over_budget(
            &messages,
            tools::TURN_TOOL_OUTPUT_BUDGET_CHARS
        ));
        assert_eq!(messages[23]["content"].as_str().unwrap().len(), 18000);
    }

    #[test]
    fn actual_midturn_compaction_keeps_a_complete_chat_tool_exchange() {
        let mut messages = vec![
            json!({"role": "system", "content": "system"}),
            json!({"role": "user", "content": "initial request"}),
            json!({"role": "assistant", "content": "a b c d e f g h\n".repeat(20_000)}),
            json!({"role": "user", "content": "current task"}),
            json!({"role": "assistant", "tool_calls": [{"id": "a"}, {"id": "b"}]}),
            json!({"role": "tool", "tool_call_id": "a", "content": "one"}),
            json!({"role": "tool", "tool_call_id": "b", "content": "two"}),
            json!({"role": "assistant", "content": "done"}),
            json!({"role": "user", "content": "next"}),
            json!({"role": "assistant", "content": "answer"}),
            json!({"role": "user", "content": "latest"}),
        ];
        let (before, after) = midturn_compact_messages(&mut messages, 120_000, &mut |_| {
            Some("/test/archive.jsonl".into())
        })
        .expect("threshold must trigger compaction");
        assert!(after < before);
        let mut call_ids = HashSet::new();
        for message in &messages {
            for id in tool_exchange_ids(message, true) {
                assert!(call_ids.contains(id), "orphan result {id}");
            }
            call_ids.extend(tool_exchange_ids(message, false));
        }
        assert_eq!(call_ids.len(), 2);
        assert_eq!(messages.last().unwrap()["content"], "latest");
    }

    #[test]
    fn midturn_cut_keeps_chat_parallel_tool_results_with_their_assistant() {
        let messages = vec![
            json!({"role": "user", "content": "request"}),
            json!({"role": "assistant", "tool_calls": [{"id": "a"}, {"id": "b"}]}),
            json!({"role": "tool", "tool_call_id": "a", "content": "one"}),
            json!({"role": "tool", "tool_call_id": "b", "content": "two"}),
            json!({"role": "assistant", "content": "done"}),
        ];
        for cut in 2..=3 {
            assert_eq!(atomic_compress_end(&messages, cut), 1);
        }
    }

    #[test]
    fn midturn_cut_keeps_anthropic_tool_use_and_result_blocks_together() {
        let messages = vec![
            json!({"role": "user", "content": "request"}),
            json!({"role": "assistant", "content": [
                {"type": "thinking", "thinking": "plan", "signature": "sig"},
                {"type": "tool_use", "id": "a", "name": "read", "input": {}}
            ]}),
            json!({"role": "user", "content": [
                {"type": "tool_result", "tool_use_id": "a", "content": "one"}
            ]}),
            json!({"role": "assistant", "content": "done"}),
        ];
        assert_eq!(atomic_compress_end(&messages, 2), 1);
    }

    #[test]
    fn midturn_cut_between_function_call_and_output_moves_before_replay() {
        let messages = vec![
            json!({ "role": "system", "content": "system" }),
            json!({ "role": "user", "content": "old request" }),
            json!({ "type": "reasoning", "id": "reasoning-1" }),
            json!({ "type": "function_call", "call_id": "call-1" }),
            json!({
                "role": "assistant",
                "content": "",
                "tool_calls": [{ "id": "call-1" }],
                "openaiResponsesShadow": true
            }),
            json!({
                "type": "function_call_output",
                "call_id": "call-1",
                "output": "done"
            }),
            json!({
                "role": "tool",
                "tool_call_id": "call-1",
                "content": "done",
                "openaiResponsesShadow": true
            }),
            json!({ "role": "user", "content": "latest request" }),
        ];

        assert_eq!(atomic_compress_end(&messages, 5), 2);
    }

    #[test]
    fn midturn_cut_between_reasoning_and_function_call_keeps_the_reasoning_group() {
        let messages = vec![
            json!({ "role": "system", "content": "system" }),
            json!({ "role": "user", "content": "old request" }),
            json!({ "type": "reasoning", "id": "reasoning-1" }),
            json!({ "type": "function_call", "call_id": "call-1" }),
            json!({
                "role": "assistant",
                "content": "",
                "tool_calls": [{ "id": "call-1" }],
                "openaiResponsesShadow": true
            }),
            json!({
                "type": "function_call_output",
                "call_id": "call-1",
                "output": "done"
            }),
            json!({ "role": "assistant", "content": "finished" }),
        ];

        assert_eq!(atomic_compress_end(&messages, 3), 2);
    }
}

#[cfg(test)]
mod budget_tests {
    use super::*;
    #[test]
    fn thresholds_follow_the_model_window_instead_of_absolute_token_constants() {
        let make = |window| ModelRequest {
            provider: serde_json::from_value(
                json!({"id":"test", "label":"Test", "routeId":"custom_openai_compatible"}),
            )
            .unwrap(),
            model: "model".into(),
            messages: vec![],
            tools: vec![],
            tool_choice: ModelToolChoice::Auto,
            host_dispatcher: None,
            capabilities: ModelCapabilityProfile {
                context_window: Some(window),
                supports_image_input: false,
                supports_tool_calling: false,
                supports_streaming: false,
                supports_tool_choice: false,
            },
            input_downgrades: vec![],
            evidence_refs: vec![],
            token_estimate: 0,
            context_trimmed: false,
        };
        let small = ContextBudget::for_request(&make(32_000));
        let large = ContextBudget::for_request(&make(1_000_000));
        assert!(small.midturn < 32_000);
        assert!(large.micro > 700_000);
        assert!(small.micro < small.midturn);
    }
    #[test]
    fn compaction_requires_a_real_archive_and_preserves_result_identity() {
        let original = vec![
            json!({"role":"assistant", "content":[{"type":"tool_use", "id":"a", "name":"read_file"}, {"type":"tool_use", "id":"b", "name":"read_file"}]}),
            json!({"role":"user", "content":[{"type":"tool_result", "tool_use_id":"a", "content":"first".repeat(300)}, {"type":"tool_result", "tool_use_id":"b", "content":"second".repeat(300)}]}),
        ];
        let mut messages = original.clone();
        assert_eq!(micro_compact_messages(&mut messages, 0, &mut |_| None), 0);
        assert_eq!(messages, original);
        let temp = tempfile::tempdir().unwrap();
        let store = ToolArtifactStore::from_root(temp.path().to_path_buf());
        let mut paths = Vec::new();
        let mut archive = |items: &[Value]| {
            let reference = store.write_text(
                "s",
                "t",
                "compact",
                ToolArtifactKind::ToolOutput,
                &serde_json::to_string(items).unwrap(),
            )?;
            let path = reference["path"].as_str()?.to_string();
            paths.push(path.clone());
            Some(path)
        };
        assert_eq!(micro_compact_messages(&mut messages, 0, &mut archive), 2);
        for (index, id) in ["a", "b"].iter().enumerate() {
            assert_eq!(messages[1]["content"][index]["type"], "tool_result");
            assert_eq!(messages[1]["content"][index]["tool_use_id"], *id);
        }
        assert!(
            std::fs::read_to_string(&paths[0])
                .unwrap()
                .contains("first")
        );
        assert!(
            std::fs::read_to_string(&paths[1])
                .unwrap()
                .contains("second")
        );
    }
}

#[cfg(test)]
mod archive_contract_tests {
    use super::*;
    #[test]
    fn handoff_carries_task_previous_findings_and_chat_call_arguments() {
        let mut messages = vec![
            json!({"role":"system","content":"private instructions"}),
            json!({"role":"user","content":"review the player"}),
            json!({"role":"system","content":format!("{}already reviewed playback","x".repeat(6000))}),
            json!({"role":"assistant","content":"","tool_calls":[{"id":"r","function":{"name":"read_file","arguments":json!({"path":"audio.cpp","startLine":41}).to_string()}}]}),
            json!({"role":"tool","tool_call_id":"r","content":"a".repeat(12000)}),
            json!({"role":"assistant","content":"latest"}),
        ];
        midturn_compact_messages(&mut messages, 1000, &mut |_| Some("archive".into())).unwrap();
        let source = messages[2]["lyraSource"].as_str().unwrap();
        for part in [
            "review the player",
            "already reviewed playback",
            "audio.cpp",
            "startLine",
        ] {
            assert!(source.contains(part), "{part}");
        }
        assert!(!source.contains("private instructions"));
    }
    #[test]
    fn midturn_references_an_actual_readable_archive_without_fake_session_ids() {
        let temp = tempfile::tempdir().unwrap();
        let store = ToolArtifactStore::from_root(temp.path().to_path_buf());
        let original =
            json!({"role":"assistant", "content":"alpha beta gamma delta\n".repeat(5000)});
        let mut messages = vec![
            json!({"role":"system", "content":"system"}),
            json!({"role":"user", "content":"first"}),
            original.clone(),
            json!({"role":"user", "content":"latest"}),
        ];
        let mut path = String::new();
        let mut archive = |items: &[Value]| {
            let reference = store.write_text(
                "s",
                "t",
                "compact",
                ToolArtifactKind::ToolOutput,
                &serde_json::to_string(items).unwrap(),
            )?;
            path = reference["path"].as_str()?.to_string();
            Some(path.clone())
        };
        assert!(midturn_compact_messages(&mut messages, 1000, &mut archive).is_some());
        let records: Vec<Value> =
            serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(records, vec![original]);
        let summary = messages[2]["content"].as_str().unwrap();
        assert!(summary.contains(&path));
        assert!(!summary.contains("cut_store"));
        assert!(!summary.contains("lyra_session_read_message"));
    }
}
