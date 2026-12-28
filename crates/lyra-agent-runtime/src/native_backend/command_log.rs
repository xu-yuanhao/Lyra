//! Bounded, non-blocking diagnostic index. No command text, paths, environment or output.
use serde_json::{Value, json};
use std::{
    fs,
    io::Write,
    path::Path,
    sync::{
        OnceLock,
        mpsc::{SyncSender, sync_channel},
    },
};

fn append(dir: &Path, line: &str) -> std::io::Result<()> {
    fs::create_dir_all(dir)?;
    let path = dir.join("command-failures.jsonl");
    if fs::metadata(&path).is_ok_and(|m| m.len() >= 1024 * 1024) {
        let previous = dir.join("command-failures.1.jsonl");
        if previous.exists() {
            fs::remove_file(&previous)?;
        }
        fs::rename(&path, previous)?;
    }
    let mut opts = fs::OpenOptions::new();
    opts.create(true).append(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    writeln!(opts.open(path)?, "{line}")
}

fn push(event: Value) {
    static LOG: OnceLock<SyncSender<Value>> = OnceLock::new();
    let writer = LOG.get_or_init(|| {
        let (tx, rx) = sync_channel::<Value>(256);
        let _ = std::thread::Builder::new()
            .name("command-log".into())
            .spawn(move || {
                let dir = super::state::runtime_root().join("logs");
                for event in rx {
                    let _ = append(&dir, &event.to_string());
                }
            });
        tx
    });
    let _ = writer.try_send(event);
}

fn field(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
        .take(96)
        .collect()
}

fn entry(session: &str, turn: &str, t: &Value) -> Option<Value> {
    if t["status"] != "failed" || !matches!(t["name"].as_str(), Some("shell" | "terminal")) {
        return None;
    }
    let out = &t["output"];
    let raw = &out["raw"];
    Some(
        json!({"at":chrono::Utc::now(),"session":field(session),"turn":field(turn),
        "tool":t["name"],"id":field(t["id"].as_str().unwrap_or_default()),
        "code":field(out["error"]["code"].as_str().unwrap_or("host_failure")),
        "pid":raw["pid"].as_u64(),"exit":raw["exitCode"].as_i64(),"ms":raw["elapsedMs"].as_u64()}),
    )
}

pub(super) fn record(session: &str, turn: &str, t: &Value) {
    if let Some(event) = entry(session, turn, t) {
        push(event);
    }
}
pub(super) fn background(session: &str, turn: &str, pid: u32, exit: Option<i32>) {
    push(
        json!({"at":chrono::Utc::now(),"session":field(session),"turn":field(turn),
        "tool":"shell","code":"background_exit","pid":pid,"exit":exit}),
    );
}

#[test]
fn logs_only_failure_metadata_and_rotates() {
    let dir = tempfile::tempdir().unwrap();
    let mut tool = json!({"name":"shell","status":"completed","input":{"command":"secret"},"output":{"raw":{"exitCode":87,"stdout":"secret"}}});
    assert!(entry("s", "t", &tool).is_none());
    tool["status"] = json!("failed");
    let e = entry("s", "t", &tool).unwrap();
    assert_eq!(e["exit"], 87);
    assert!(!e.to_string().contains("secret"));
    append(dir.path(), &"x".repeat(1024 * 1024)).unwrap();
    append(dir.path(), &e.to_string()).unwrap();
    assert!(dir.path().join("command-failures.1.jsonl").exists());
}
