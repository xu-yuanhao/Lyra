//! Private stdio worker. Keep native accessibility handles and snapshots on one
//! thread without blocking Electron or the daemon's request executor.
use lyra_computer_use_core as computer;
use serde_json::{Value, json};
use std::io::{self, BufRead, Write};

fn dispatch(mut request: Value) -> String {
    let method = request["method"].as_str().unwrap_or_default().to_owned();
    let payload = &mut request["payload"];
    let invalid = || {
        json!({"ok":false,"error":{"kind":"invalidArgument","message":"Unsupported computer request"}}).to_string()
    };
    let Some(fields) = payload.as_object_mut() else {
        return invalid();
    };
    fields.retain(|_, v| !v.is_null());
    if method == "fillProtected" {
        let Some(target) = fields.get("target") else {
            return invalid();
        };
        let current: Value =
            serde_json::from_str(&computer::observe_json("{}")).unwrap_or_default();
        if !target["windowRef"].is_string()
            || target["windowRef"] != current["focusedWindow"]["windowRef"]
            || !target["appRef"].is_string()
            || target["appRef"] != current["foregroundApp"]["appRef"]
            || !fields["text"].as_str().is_some_and(|v| !v.is_empty())
        {
            return invalid();
        }
        let request = json!({"action":"setText","credentialFill":true,"osRef":fields.get("osRef"),"text":fields.get("text")});
        let result: Value =
            serde_json::from_str(&computer::act_json(&request.to_string())).unwrap_or_default();
        return if result["ok"] == true {
            json!({"ok":true,"credentialFill":true}).to_string()
        } else {
            invalid()
        };
    }
    if fields.contains_key("credentialFill") || fields.contains_key("sensitiveValueRef") {
        return json!({"ok":false,"error":{"kind":"unavailable","message":"Use manual input for protected fields."}}).to_string();
    }
    if let Some(mode) = fields.get("mode") {
        if !matches!(
            mode.as_str(),
            Some("shared" | "background-semantic" | "isolated-session")
        ) {
            return invalid();
        }
    }
    let run: fn(&str) -> String = match method.as_str() {
        "listApps" => computer::list_apps_json,
        "observe" => computer::observe_json,
        "focus" => computer::focus_json,
        "map" => computer::map_json,
        "find" => computer::find_json,
        "act" => computer::act_json,
        "diff" => computer::diff_json,
        "explain" => computer::explain_json,
        _ => return invalid(),
    };
    run(&payload.to_string())
}

pub fn run() {
    let mut stdout = io::stdout().lock();
    for line in io::stdin().lock().lines().map_while(Result::ok) {
        let result = dispatch(serde_json::from_str(&line).unwrap_or_default());
        if writeln!(stdout, "{result}")
            .and_then(|_| stdout.flush())
            .is_err()
        {
            break;
        }
    }
}
