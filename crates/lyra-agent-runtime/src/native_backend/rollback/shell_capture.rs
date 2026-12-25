use super::workspace::{Index, link};
use super::*;
use std::sync::{Arc, Mutex, OnceLock};
type Slot = Arc<OnceLock<Mutex<Index>>>;
type Key = (String, String);
#[derive(Default)]
struct Registry {
    active: std::collections::HashMap<Key, Slot>,
    idle: Option<Index>,
}
fn registry() -> &'static Mutex<Registry> {
    static REG: OnceLock<Mutex<Registry>> = OnceLock::new();
    REG.get_or_init(Default::default)
}
pub(crate) struct ShellCapture {
    key: Key,
    slot: Slot,
}
fn note(c: &mut RollbackCheckpoint, text: &str) {
    if !c.warnings.iter().any(|s| s == text) {
        c.warnings.push(text.to_owned());
    }
}
pub(crate) fn warn_rollback(session_id: &str, turn_id: &str, text: &str) {
    if let Ok(mut state) = state().lock()
        && let Some(session) = state.sessions.get_mut(session_id)
        && let Some(c) = session
            .rollback_checkpoints
            .iter_mut()
            .find(|c| c.turn_id == turn_id)
    {
        note(c, text);
        session.dirty = true;
    }
}

pub(crate) async fn begin_shell_capture(session_id: &str, turn_id: &str) -> Option<ShellCapture> {
    let root = {
        let mut state = state().lock().ok()?;
        let s = state.sessions.get_mut(session_id)?;
        let c = s
            .rollback_checkpoints
            .iter_mut()
            .find(|c| c.turn_id == turn_id)?;
        let root = normalize_path(Path::new(s.snapshot.get("workingDir")?.as_str()?));
        if !root.is_absolute()
            || root.parent().is_none()
            || s.snapshot["workingDirIsHome"] == true
            || dirs::home_dir().as_ref() == Some(&root)
            || fs::symlink_metadata(&root).map_or(true, |m| link(&m))
        {
            note(c, "主目录、磁盘根目录或链接项目未自动备份终端改动。");
            s.dirty = true;
            return None;
        }
        root
    };

    let key = (session_id.to_owned(), turn_id.to_owned());
    tokio::task::spawn_blocking(move || {
        let slot = registry()
            .lock()
            .unwrap()
            .active
            .entry(key.clone())
            .or_default()
            .clone();
        slot.get_or_init(|| {
            let cached = registry().lock().unwrap().idle.take_if(|i| i.root == root);
            let index = if let Some(mut i) = cached {
                i.sync(true);
                i
            } else {
                Index::start(root)
            };
            Mutex::new(index)
        });
        ShellCapture { key, slot }
    })
    .await
    .ok()
}
pub(crate) async fn finish_shell_capture(capture: Option<ShellCapture>) {
    if let Some(c) = capture {
        let _ = tokio::task::spawn_blocking(move || {
            let late = !registry().lock().unwrap().active.contains_key(&c.key);
            c.flush(late);
        })
        .await;
    }
}
pub(crate) fn seal_shell_turn(session: &str, turn: &str) {
    let key = (session.to_owned(), turn.to_owned());
    let slot = registry().lock().unwrap().active.remove(&key);
    if let Some(slot) = slot {
        let c = ShellCapture { key, slot };
        c.flush(true);
        if let Ok(cell) = Arc::try_unwrap(c.slot)
            && let Some(m) = cell.into_inner()
            && let Ok(i) = m.into_inner()
        {
            let previous = registry().lock().unwrap().idle.replace(i);
            drop(previous);
        }
    }
}
impl ShellCapture {
    fn flush(&self, boundary: bool) {
        let Some(m) = self.slot.get() else { return };
        let mut i = m.lock().unwrap();
        let changes = i.sync(boundary);
        if changes.is_empty() && !boundary {
            return;
        }
        let Ok(mut state) = state().lock() else {
            return;
        };
        let Some(session) = state.sessions.get_mut(&self.key.0) else {
            return;
        };
        let Some(c) = session
            .rollback_checkpoints
            .iter_mut()
            .find(|c| c.turn_id == self.key.1)
        else {
            return;
        };
        if i.partial {
            note(
                c,
                "仅覆盖项目内可读取的普通文件，依赖、构建目录、链接或超限文件可能未备份。",
            )
        }
        if i.degraded {
            note(c, "文件通知不完整，已启用轮次边界内容复核。")
        }
        note(
            c,
            "终端记录可能包含同轮手动编辑。项目外和独立后台进程的改动不保证可恢复。",
        );
        let mut positions: std::collections::HashMap<_, _> = c
            .changed_files
            .iter()
            .enumerate()
            .map(|(j, f)| (f.absolute_path.clone(), j))
            .collect();
        for change in changes {
            let absolute_path = change.path.display().to_string();
            let pos = *positions.entry(absolute_path.clone()).or_insert_with(|| {
                let j = c.changed_files.len();
                c.changed_files.push(RollbackFileCheckpoint {
                    path: change
                        .path
                        .strip_prefix(&i.root)
                        .unwrap()
                        .display()
                        .to_string(),
                    absolute_path,
                    before_exists: change.old.is_some(),
                    before_content: change.old.map(|v| store_bytes(v, true)),
                    binary: true,
                    after_exists: None,
                    after_content: None,
                    expected_hash: None,
                    artifact_refs: vec![],
                });
                j
            });
            let f = &mut c.changed_files[pos];
            f.after_exists = Some(change.new.is_some());
            f.expected_hash = change.new;
        }
        session.dirty = true;
        let _ = state.save_state();
    }
}
