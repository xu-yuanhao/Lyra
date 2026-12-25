//! Project-scoped metadata review. No contents, imported code, or server configuration are opened.
use super::*;
use rusqlite::{Connection, OpenFlags, OptionalExtension, TransactionBehavior, params};
use std::{io, sync::Mutex as StdMutex};
const MAX: usize = 128;
const TTL: Duration = Duration::from_secs(300);
fn failure() -> AgentRuntimeError {
    AgentRuntimeError::Core("source review unavailable or changed".into())
}
fn unsafe_path() -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, "unsupported source entry")
}
fn slug(s: &str) -> bool {
    (1..=48).contains(&s.len())
        && s.as_bytes()[0].is_ascii_lowercase()
        && s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
}
// Retain pinned parent handles on Windows; open every segment without traversing reparse points.
#[cfg(windows)]
mod anchor {
    use super::*;
    use std::{
        fs::{File, OpenOptions},
        os::windows::{
            fs::{MetadataExt, OpenOptionsExt},
            io::AsRawHandle,
        },
    };
    #[repr(C)]
    #[derive(Default)]
    struct WInfo {
        attrib: u32,
        created: [u32; 2],
        accessed: [u32; 2],
        written: [u32; 2],
        volume: u32,
        size: [u32; 2],
        links: u32,
        index: [u32; 2],
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetFileInformationByHandle(h: *mut std::ffi::c_void, info: *mut WInfo) -> i32;
    }
    pub(super) struct Dir {
        path: PathBuf,
        pins: Vec<Arc<File>>,
    }
    fn open(p: &Path, is_dir: bool) -> io::Result<File> {
        let f = OpenOptions::new()
            .access_mode(0x80)
            .share_mode(3)
            .custom_flags(0x02200000)
            .open(p)?;
        let m = f.metadata()?;
        if (m.file_attributes() & 0x400) != 0
            || (is_dir && !m.is_dir())
            || (!is_dir && !m.is_file())
        {
            return Err(unsafe_path());
        }
        Ok(f)
    }
    impl Dir {
        pub fn root(p: &Path) -> io::Result<Self> {
            use std::path::{Component, Prefix};
            if !p.is_absolute()
                || !matches!(p.components().next(),Some(Component::Prefix(x)) if matches!(x.kind(),Prefix::Disk(_)|Prefix::VerbatimDisk(_)))
            {
                return Err(unsafe_path());
            }
            let mut pins = Vec::new();
            let parts = p.ancestors().collect::<Vec<_>>();
            for q in parts.into_iter().rev() {
                pins.push(Arc::new(open(q, true)?));
            }
            Ok(Self {
                path: p.to_owned(),
                pins,
            })
        }
        pub fn dir(&self, n: &str) -> io::Result<Self> {
            let path = self.path.join(n);
            let mut pins = self.pins.clone();
            pins.push(Arc::new(open(&path, true)?));
            Ok(Self { path, pins })
        }
        pub fn names(&self) -> io::Result<Vec<String>> {
            let mut out = Vec::new();
            for (i, e) in fs::read_dir(&self.path)?.enumerate() {
                if i >= MAX {
                    return Err(unsafe_path());
                }
                let e = e?;
                if let Some(n) = e.file_name().to_str().filter(|s| slug(s)) {
                    if e.file_type()?.is_dir() {
                        out.push(n.to_owned())
                    }
                }
            }
            Ok(out)
        }
        pub fn stamp(&self, n: &str) -> io::Result<String> {
            let f = open(&self.path.join(n), false)?;
            let mut i = WInfo::default();
            // The only queried fields are file identity, size, link count and last write time.
            if unsafe { GetFileInformationByHandle(f.as_raw_handle(), &mut i) } == 0 {
                return Err(io::Error::last_os_error());
            }
            if i.links != 1 {
                return Err(unsafe_path());
            }
            Ok(format!(
                "{}:{:?}:{:?}:{:?}",
                i.volume, i.index, i.size, i.written
            ))
        }
    }
}
// Directory enumeration and metadata are relative to the already-open descriptor, never a joined ambient path.
#[cfg(unix)]
mod anchor {
    use super::*;
    use std::{
        ffi::{CStr, CString},
        os::fd::{AsRawFd, FromRawFd, OwnedFd},
        os::unix::ffi::OsStrExt,
    };
    pub(super) struct Dir(OwnedFd);
    fn directory(parent: i32, n: &[u8]) -> io::Result<Dir> {
        let n = CString::new(n).map_err(|_| unsafe_path())?;
        let fd = unsafe {
            libc::openat(
                parent,
                n.as_ptr(),
                libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC,
            )
        };
        if fd < 0 {
            Err(io::Error::last_os_error())
        } else {
            Ok(Dir(unsafe { OwnedFd::from_raw_fd(fd) }))
        }
    }
    impl Dir {
        pub fn root(p: &Path) -> io::Result<Self> {
            use std::path::Component;
            if !p.is_absolute() {
                return Err(unsafe_path());
            }
            let mut d = directory(libc::AT_FDCWD, b"/")?;
            for c in p.components() {
                match c {
                    Component::RootDir => {}
                    Component::Normal(n) => d = directory(d.0.as_raw_fd(), n.as_bytes())?,
                    _ => return Err(unsafe_path()),
                }
            }
            Ok(d)
        }
        pub fn dir(&self, n: &str) -> io::Result<Self> {
            directory(self.0.as_raw_fd(), n.as_bytes())
        }
        pub fn names(&self) -> io::Result<Vec<String>> {
            struct Listing(*mut libc::DIR);
            impl Drop for Listing {
                fn drop(&mut self) {
                    unsafe {
                        libc::closedir(self.0);
                    }
                }
            }
            let d = self.dir(".")?;
            use std::os::fd::IntoRawFd;
            let fd = d.0.into_raw_fd();
            let raw = unsafe { libc::fdopendir(fd) };
            if raw.is_null() {
                let e = io::Error::last_os_error();
                unsafe { libc::close(fd) };
                return Err(e);
            }
            let d = Listing(raw);
            let mut out = Vec::new();
            for _ in 0..MAX + 3 {
                #[cfg(any(target_os = "linux", target_os = "android"))]
                let ep = unsafe { libc::__errno_location() };
                #[cfg(any(target_os = "macos", target_os = "ios", target_os = "freebsd"))]
                let ep = unsafe { libc::__error() };
                unsafe { *ep = 0 };
                let e = unsafe { libc::readdir(d.0) };
                if e.is_null() {
                    return if unsafe { *ep } == 0 {
                        Ok(out)
                    } else {
                        Err(io::Error::last_os_error())
                    };
                }
                let n = unsafe { CStr::from_ptr((*e).d_name.as_ptr()) };
                if let Ok(s) = n.to_str() {
                    if slug(s) {
                        out.push(s.to_owned())
                    }
                }
            }
            Err(unsafe_path())
        }
        pub fn stamp(&self, n: &str) -> io::Result<String> {
            let n = CString::new(n).map_err(|_| unsafe_path())?;
            let mut st = std::mem::MaybeUninit::<libc::stat>::uninit();
            if unsafe {
                libc::fstatat(
                    self.0.as_raw_fd(),
                    n.as_ptr(),
                    st.as_mut_ptr(),
                    libc::AT_SYMLINK_NOFOLLOW,
                )
            } != 0
            {
                return Err(io::Error::last_os_error());
            }
            let st = unsafe { st.assume_init() };
            if (st.st_mode & libc::S_IFMT) != libc::S_IFREG || st.st_nlink != 1 {
                return Err(unsafe_path());
            }
            Ok(format!(
                "{}:{}:{}:{}:{}:{}",
                st.st_dev, st.st_ino, st.st_size, st.st_mtime, st.st_mtime_nsec, st.st_ctime_nsec
            ))
        }
    }
}
use anchor::Dir;
fn optional<T>(r: io::Result<T>) -> AgentRuntimeResult<Option<T>> {
    match r {
        Ok(v) => Ok(Some(v)),
        Err(e)
            if matches!(
                e.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
            ) =>
        {
            Ok(None)
        }
        Err(_) => Err(failure()),
    }
}
fn paths(s: &str) -> AgentRuntimeResult<(&'static [&'static str], &'static [&'static str])> {
    Ok(match s {
        "claude" => (&[".claude/skills"], &[".mcp.json"]),
        "cursor" => (&[".cursor/skills"], &[".cursor/mcp.json"]),
        "codex" => (&[".agents/skills"], &[".codex/config.toml"]),
        "opencode" => (
            &[".opencode/skill", ".opencode/skills"],
            &["opencode.json", "opencode.jsonc"],
        ),
        "zed" => (&[".agents/skills"], &[".zed/settings.json"]),
        _ => return Err(failure()),
    })
}
fn descend(d: &Dir, rel: &str) -> AgentRuntimeResult<Option<Dir>> {
    let mut hold = None;
    for part in rel.split('/') {
        let Some(next) = optional(hold.as_ref().unwrap_or(d).dir(part))? else {
            return Ok(None);
        };
        hold = Some(next)
    }
    Ok(hold)
}
#[derive(Clone)]
struct Row {
    id: String,
    rel: String,
    kind: &'static str,
    stamp: String,
}
fn scan(root: &Path, source: &str) -> AgentRuntimeResult<Vec<Row>> {
    let (skills, mcp) = paths(source)?;
    let d = Dir::root(root).map_err(|_| failure())?;
    let mut rows = Vec::new();
    let mut add = |rel: String, kind, stamp: String| {
        rows.push(Row {
            id: Uuid::new_v4().to_string(),
            rel,
            kind,
            stamp,
        })
    };
    for &base in skills {
        if let Some(b) = descend(&d, base)? {
            for s in b.names().map_err(|_| failure())? {
                if let Some(folder) = optional(b.dir(&s))? {
                    if let Some(st) = optional(folder.stamp("SKILL.md"))? {
                        add(format!("{base}/{s}/SKILL.md"), "skill", st)
                    }
                }
            }
        }
    }
    for &rel in mcp {
        let stamp = if let Some((dir, name)) = rel.rsplit_once('/') {
            match descend(&d, dir)? {
                Some(b) => optional(b.stamp(name))?,
                None => None,
            }
        } else {
            optional(d.stamp(rel))?
        };
        if let Some(st) = stamp {
            add(rel.to_string(), "mcpFile", st)
        }
    }
    if rows.len() > MAX {
        return Err(failure());
    }
    rows.sort_by(|a, b| a.rel.cmp(&b.rel));
    Ok(rows)
}
struct Ticket {
    at: Instant,
    project: String,
    source: String,
    root: PathBuf,
    rows: Vec<Row>,
}
static CACHE: OnceLock<StdMutex<HashMap<String, Ticket>>> = OnceLock::new();
fn tickets() -> &'static StdMutex<HashMap<String, Ticket>> {
    CACHE.get_or_init(Default::default)
}
fn native_project(v: &Value) -> AgentRuntimeResult<(String, PathBuf, String)> {
    let id = v
        .get("projectId")
        .and_then(Value::as_str)
        .ok_or_else(failure)?;
    let source = v
        .get("sourceId")
        .and_then(Value::as_str)
        .ok_or_else(failure)?;
    paths(source)?;
    let project = projects::read_projects()?
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(failure)?;
    let p = PathBuf::from(project.path);
    let real = fs::canonicalize(&p).map_err(|_| failure())?;
    if p != real || real.parent().is_none() {
        return Err(failure());
    }
    if let Some(home) = dirs::home_dir().and_then(|h| fs::canonicalize(h).ok()) {
        if home.starts_with(&real) {
            return Err(failure());
        }
    }
    Ok((id.to_owned(), real, source.to_owned()))
}
fn ledger(runtime: &Path, create: bool) -> AgentRuntimeResult<Option<Connection>> {
    if !runtime.is_dir() {
        return Err(failure());
    }
    let real = fs::canonicalize(runtime).map_err(|_| failure())?;
    let _pin = Dir::root(&real).map_err(|_| failure())?;
    let path = real.join("source-review.v1.sqlite");
    let exists = match fs::symlink_metadata(&path) {
        Ok(m) if m.is_file() && !m.file_type().is_symlink() => true,
        Ok(_) => return Err(failure()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => false,
        Err(_) => return Err(failure()),
    };
    if !exists && !create {
        return Ok(None);
    }
    let flags = (if create {
        OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_CREATE
    } else {
        OpenFlags::SQLITE_OPEN_READ_ONLY
    }) | OpenFlags::SQLITE_OPEN_NOFOLLOW;
    let db = Connection::open_with_flags(path, flags).map_err(|_| failure())?;
    db.busy_timeout(Duration::from_secs(3))
        .map_err(|_| failure())?;
    if create {
        db.execute_batch("CREATE TABLE IF NOT EXISTS source_review (project TEXT NOT NULL, source TEXT NOT NULL, rel TEXT NOT NULL, stamp TEXT NOT NULL, PRIMARY KEY(project,source,rel)) WITHOUT ROWID;").map_err(|_|failure())?
    }
    Ok(Some(db))
}
fn status(db: Option<&Connection>, p: &str, s: &str, r: &Row) -> AgentRuntimeResult<&'static str> {
    let Some(db) = db else { return Ok("ready") };
    let val: Option<String> = db
        .query_row(
            "SELECT stamp FROM source_review WHERE project=?1 AND source=?2 AND rel=?3",
            params![p, s, r.rel],
            |r| r.get(0),
        )
        .optional()
        .map_err(|_| failure())?;
    Ok(match val {
        Some(v) if v == r.stamp => "saved",
        Some(_) => "conflict",
        None => "ready",
    })
}
fn preview(runtime: &Path, p: String, root: PathBuf, s: String) -> AgentRuntimeResult<Value> {
    let rows = scan(&root, &s)?;
    let db = ledger(runtime, false)?;
    let mut items = Vec::new();
    for r in &rows {
        items.push(
            json!({"id":r.id,"kind":r.kind,"label":r.rel,"status":status(db.as_ref(),&p,&s,r)?}),
        )
    }
    let id = Uuid::new_v4().to_string();
    let mut cache = tickets().lock().map_err(|_| failure())?;
    cache.retain(|_, t| t.at.elapsed() < TTL);
    if cache.len() >= 32 {
        if let Some(old) = cache
            .iter()
            .min_by_key(|(_, t)| t.at)
            .map(|(k, _)| k.clone())
        {
            cache.remove(&old);
        }
    }
    cache.insert(
        id.clone(),
        Ticket {
            at: Instant::now(),
            project: p,
            source: s,
            root,
            rows,
        },
    );
    Ok(json!({"previewId":id,"items":items}))
}
fn commit(
    runtime: &Path,
    p: &str,
    root: &Path,
    s: &str,
    id: &str,
    selected: &[Value],
) -> AgentRuntimeResult<Value> {
    if selected.is_empty() || selected.len() > MAX {
        return Err(failure());
    }
    let mut cache = tickets().lock().map_err(|_| failure())?;
    let t = cache.get(id).ok_or_else(failure)?;
    if t.at.elapsed() >= TTL || t.project != p || t.source != s || t.root != root {
        return Err(failure());
    }
    let t = cache.remove(id).ok_or_else(failure)?;
    drop(cache);
    let current = scan(root, s)?;
    let mut seen = HashSet::new();
    let mut checked = Vec::new();
    for key in selected {
        let key = key.as_str().ok_or_else(failure)?;
        if !seen.insert(key) {
            return Err(failure());
        }
        let old = t.rows.iter().find(|r| r.id == key).ok_or_else(failure)?;
        let same = current
            .iter()
            .any(|r| r.rel == old.rel && r.stamp == old.stamp && r.kind == old.kind);
        if !same {
            return Err(failure());
        }
        checked.push(old);
    }
    let mut db = ledger(runtime, true)?.ok_or_else(failure)?;
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|_| failure())?;
    for r in &checked {
        if status(Some(&tx), p, s, r)? != "ready" {
            return Err(failure());
        }
        tx.execute(
            "INSERT INTO source_review(project,source,rel,stamp) VALUES (?1,?2,?3,?4)",
            params![p, s, r.rel, r.stamp],
        )
        .map_err(|_| failure())?;
    }
    tx.commit().map_err(|_| failure())?;
    Ok(json!({"saved":checked.len()}))
}
pub(crate) fn preview_scoped(v: Value) -> AgentRuntimeResult<Value> {
    let (p, root, s) = native_project(&v)?;
    preview(&runtime_root(), p, root, s)
}
pub(crate) fn commit_selected(v: Value) -> AgentRuntimeResult<Value> {
    let (p, root, s) = native_project(&v)?;
    let id = v["previewId"].as_str().ok_or_else(failure)?;
    let selected = v["itemIds"].as_array().ok_or_else(failure)?;
    commit(&runtime_root(), &p, &root, &s, id, selected)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn review_queue_is_scoped_atomic_inactive_and_metadata_only() {
        let temp = tempfile::tempdir().unwrap();
        let rt = temp.path().join("rt");
        fs::create_dir(&rt).unwrap();
        let a = temp.path().join("a");
        let b = temp.path().join("b");
        for d in [&a, &b] {
            fs::create_dir_all(d.join(".cursor/skills/note")).unwrap();
            fs::write(
                d.join(".cursor/skills/note/SKILL.md"),
                "PRIVATE TEST MARKER",
            )
            .unwrap();
            fs::write(d.join(".cursor/mcp.json"), "{not parsed}").unwrap();
        }
        let get = |p: &str, root: &Path| {
            preview(&rt, p.to_owned(), root.to_owned(), "cursor".into()).unwrap()
        };
        let v = get("A", &a);
        let id = v["previewId"].as_str().unwrap();
        let rows = v["items"].as_array().unwrap();
        assert_eq!(rows.len(), 2);
        assert!(!v.to_string().contains("PRIVATE"));
        let keys = rows.iter().map(|r| r["id"].clone()).collect::<Vec<_>>();
        assert!(commit(&rt, "B", &b, "cursor", id, &keys).is_err());
        assert_eq!(
            commit(&rt, "A", &a, "cursor", id, &keys[..1]).unwrap()["saved"],
            1
        );
        assert!(commit(&rt, "A", &a, "cursor", id, &keys).is_err());
        let v = get("A", &a);
        assert_eq!(v["items"][0]["status"], "saved");
        assert_eq!(v["items"][1]["status"], "ready");
        let keys = v["items"]
            .as_array()
            .unwrap()
            .iter()
            .rev()
            .map(|r| r["id"].clone())
            .collect::<Vec<_>>();
        assert!(
            commit(
                &rt,
                "A",
                &a,
                "cursor",
                v["previewId"].as_str().unwrap(),
                &keys
            )
            .is_err()
        );
        assert_eq!(get("A", &a)["items"][1]["status"], "ready");
        let v = get("A", &a);
        let k = v["items"][1]["id"].clone();
        fs::write(
            a.join(".cursor/skills/note/SKILL.md"),
            "changed, no content is read",
        )
        .unwrap();
        assert!(
            commit(
                &rt,
                "A",
                &a,
                "cursor",
                v["previewId"].as_str().unwrap(),
                &[k]
            )
            .is_err()
        );
        assert!(
            get("B", &b)["items"]
                .as_array()
                .unwrap()
                .iter()
                .all(|r| r["status"] == "ready")
        );
        assert!(paths("../outside").is_err());
    }
}
