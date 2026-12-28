use notify::{Config, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::SystemTime,
};

const LIMIT: usize = 12000;
const BUDGET: usize = 64 * 1024 * 1024;
const FILE_LIMIT: u64 = 4 * 1024 * 1024;
pub fn link(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return true;
        }
    }
    meta.is_symlink()
}
fn excluded(path: &Path) -> bool {
    path.iter().any(|part| {
        matches!(
            part.to_str(),
            Some(
                ".git"
                    | ".hg"
                    | ".svn"
                    | "node_modules"
                    | "target"
                    | ".venv"
                    | ".lyra"
                    | "__pycache__"
                    | ".next"
            )
        )
    })
}
#[derive(Default)]
struct Pending {
    paths: HashSet<PathBuf>,
    lost: bool,
}
impl Pending {
    fn push(&mut self, root: &Path, event: notify::Result<notify::Event>) {
        let Ok(e) = event else {
            self.lost = true;
            return;
        };
        if e.need_rescan() {
            self.lost = true
        }
        if matches!(e.kind, EventKind::Access(_)) {
            return;
        }
        for path in e.paths {
            let Ok(rel) = path.strip_prefix(root) else {
                self.lost = true;
                continue;
            };
            if excluded(rel) {
                continue;
            }
            if self.paths.len() >= LIMIT {
                self.lost = true;
                break;
            }
            self.paths.insert(path);
        }
    }
}
struct Entry {
    stamp: (u64, Option<SystemTime>),
    bytes: Option<Vec<u8>>,
}
pub struct Change {
    pub path: PathBuf,
    pub old: Option<Vec<u8>>,
    pub new: Option<[u8; 32]>,
}
pub struct Index {
    pub root: PathBuf,
    files: HashMap<PathBuf, Entry>,
    size: usize,
    pending: Arc<Mutex<Pending>>,
    ignores: HashMap<PathBuf, ignore::gitignore::Gitignore>,
    watcher: Option<RecommendedWatcher>,
    excluded_links: HashSet<PathBuf>,
    pub partial: bool,
    incomplete: bool,
    pub degraded: bool,
    pub reads: u64,
    pub passes: usize,
}
impl Index {
    pub fn start(root: PathBuf) -> Self {
        let pending = Arc::new(Mutex::new(Pending::default()));
        let queue = pending.clone();
        let base = root.clone();
        let watcher = RecommendedWatcher::new(
            move |e| queue.lock().unwrap().push(&base, e),
            Config::default().with_follow_symlinks(false),
        )
        .and_then(|mut w| {
            w.watch(&root, RecursiveMode::Recursive)?;
            Ok(w)
        })
        .ok();
        let mut index = Self {
            root,
            files: HashMap::new(),
            size: 0,
            pending,
            ignores: HashMap::new(),
            degraded: watcher.is_none(),
            watcher,
            excluded_links: HashSet::new(),
            partial: false,
            incomplete: true,
            reads: 0,
            passes: 0,
        };
        index.initialize();
        index.sync(false);
        index
    }
    fn read_file(p: &Path, size: u64) -> Option<Vec<u8>> {
        use std::io::Read;
        let mut v = Vec::with_capacity(size as usize);
        fs::File::open(p)
            .and_then(|f| f.take(size + 1).read_to_end(&mut v))
            .ok()
            .filter(|&n| n as u64 == size)
            .map(|_| v)
    }
    fn initialize(&mut self) {
        self.passes += 1;
        let mut listing = HashMap::new();
        self.incomplete = !self.walk(&self.root.clone(), &mut listing, &mut 0);
        self.partial |= self.incomplete;
        let mut jobs: Vec<_> = listing.into_iter().collect();
        // Prefer covering more files when a workspace exceeds the byte budget.
        jobs.sort_unstable_by(|(a, m), (b, n)| m.len().cmp(&n.len()).then_with(|| a.cmp(b)));
        let mut budget = BUDGET;
        let mut work = Vec::new();
        for (p, m) in jobs {
            let size = m.len();
            self.files.insert(
                p.clone(),
                Entry {
                    stamp: (size, m.modified().ok()),
                    bytes: None,
                },
            );
            if size <= FILE_LIMIT && size <= budget as u64 {
                budget -= size as usize;
                work.push((p, size, None));
            } else {
                self.partial = true
            }
        }
        let chunk = work.len().div_ceil(8).max(64);
        std::thread::scope(|scope| {
            for batch in work.chunks_mut(chunk) {
                scope.spawn(move || {
                    for (p, size, data) in batch {
                        *data = Self::read_file(p, *size);
                    }
                });
            }
        });
        for (p, _, data) in work {
            if let Some(v) = data {
                self.size += v.len();
                self.reads += v.len() as u64;
                self.files.get_mut(&p).unwrap().bytes = Some(v);
            } else {
                self.partial = true
            }
        }
    }
    // Freeze ignore rules for a capture. A rule removed mid-turn must never
    // turn an existing, previously untracked path into a rollback deletion.
    fn ignored(&self, path: &Path, directory: bool) -> bool {
        for parent in path.ancestors().skip(1) {
            if let Some(rules) = self.ignores.get(parent) {
                let decision = rules.matched_path_or_any_parents(path, directory);
                if !decision.is_none() {
                    return decision.is_ignore();
                }
            }
        }
        false
    }

    fn walk(
        &mut self,
        dir: &Path,
        out: &mut HashMap<PathBuf, fs::Metadata>,
        count: &mut usize,
    ) -> bool {
        if self.passes == 1 {
            let file = dir.join(".gitignore");
            if fs::symlink_metadata(&file)
                .is_ok_and(|m| m.is_file() && !link(&m) && m.len() <= 1024 * 1024)
            {
                let (rules, error) = ignore::gitignore::Gitignore::new(file);
                self.partial |= error.is_some();
                self.ignores.insert(dir.to_owned(), rules);
            }
        }
        let Ok(list) = fs::read_dir(dir) else {
            return false;
        };
        let mut ok = true;
        for item in list {
            *count += 1;
            if *count > LIMIT {
                return false;
            }
            let Ok(entry) = item else {
                ok = false;
                continue;
            };
            let p = entry.path();
            let Ok(m) = entry.metadata() else {
                ok = false;
                continue;
            };
            if link(&m) || (!m.is_file() && !m.is_dir()) {
                self.excluded_links.insert(p);
                self.partial = true;
                continue;
            }
            if p.to_str().is_none()
                || excluded(Path::new(&entry.file_name()))
                || self.ignored(&p, m.is_dir())
            {
                self.partial = true;
                continue;
            }
            if m.is_dir() {
                ok &= self.walk(&p, out, count)
            } else if m.is_file() {
                out.insert(p, m);
            }
        }
        ok
    }
    fn safe(&self, path: &Path) -> bool {
        let Ok(rel) = path.strip_prefix(&self.root) else {
            return false;
        };
        if rel
            .components()
            .any(|c| !matches!(c, std::path::Component::Normal(_)))
        {
            return false;
        }
        for part in path.ancestors().take_while(|p| p.starts_with(&self.root)) {
            match fs::symlink_metadata(part) {
                Ok(m) if !link(&m) => (),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
                _ => return false,
            }
        }
        true
    }
    // Only turn boundaries enumerate. Even an overflow never triggers a command-time walk.
    pub fn sync(&mut self, boundary: bool) -> Vec<Change> {
        use sha2::{Digest, Sha256};
        let pending = std::mem::take(&mut *self.pending.lock().unwrap());
        self.degraded |= pending.lost || self.watcher.is_none();
        let mut paths = pending.paths;
        let mut listing = HashMap::new();
        let was_incomplete = self.incomplete;
        if boundary {
            self.passes += 1;
            if fs::symlink_metadata(&self.root).map_or(true, |m| link(&m) || !m.is_dir()) {
                self.partial = true;
                self.incomplete = true;
                return vec![];
            }
            self.incomplete = !self.walk(&self.root.clone(), &mut listing, &mut 0);
            self.partial |= self.incomplete;
            for (p, m) in &listing {
                if self.degraded
                    || m.modified().is_err()
                    || self.files.get(p).is_none_or(|e| {
                        e.stamp != (m.len(), m.modified().ok())
                            || e.bytes.is_none()
                                && m.len() <= FILE_LIMIT
                                && self.size + m.len() as usize <= BUDGET
                    })
                {
                    paths.insert(p.clone());
                }
            }
            paths.extend(
                self.files
                    .keys()
                    .filter(|p| !listing.contains_key(*p))
                    .cloned(),
            );
        }
        let mut changes = vec![];
        for p in paths {
            if p == self.root || p.to_str().is_none() || self.ignored(&p, false) {
                continue;
            }
            if !self.excluded_links.is_empty()
                && p.ancestors().any(|a| self.excluded_links.contains(a))
            {
                continue;
            }
            let meta = if let Some(m) = listing.remove(&p) {
                Some(m)
            } else {
                if !self.safe(&p) {
                    self.partial = true;
                    continue;
                }
                match fs::symlink_metadata(&p) {
                    Ok(m) if m.is_file() => Some(m),
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
                    Ok(m) if m.is_dir() => continue,
                    _ => {
                        self.partial = true;
                        continue;
                    }
                }
            };
            let prior = self.files.remove(&p);
            let known = prior.is_some();
            let old = prior.and_then(|e| e.bytes);
            self.size -= old.as_ref().map_or(0, Vec::len);
            let mut digest = None;
            let mut changed = known;
            if let Some(m) = meta {
                let stamp = (m.len(), m.modified().ok());
                if self.files.len() >= LIMIT {
                    self.partial = true;
                    self.incomplete = true;
                    continue;
                }
                let bytes = if m.len() <= FILE_LIMIT && self.size + m.len() as usize <= BUDGET {
                    Self::read_file(&p, m.len()).inspect(|v| {
                        self.reads += v.len() as u64;
                        self.size += v.len();
                    })
                } else {
                    None
                };
                changed = bytes != old;
                if changed && !(was_incomplete && !known) {
                    digest = bytes.as_ref().map(|v| Sha256::digest(v).into())
                }
                let missing = bytes.is_none();
                self.files.insert(p.clone(), Entry { stamp, bytes });
                if missing {
                    self.partial = true;
                    continue;
                }
            }
            if changed
                && !(if known {
                    old.is_none()
                } else {
                    was_incomplete || self.incomplete
                })
            {
                changes.push(Change {
                    path: p,
                    old,
                    new: digest,
                })
            }
        }
        changes
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ignored_files_cannot_become_rollback_deletions() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::write(root.join(".gitignore"), "cache/\n").unwrap();
        fs::create_dir(root.join("cache")).unwrap();
        let cached = root.join("cache/private");
        fs::write(&cached, "existing").unwrap();
        let mut snapshot = Index::start(root.to_owned());
        assert!(!snapshot.files.contains_key(&cached));
        fs::remove_file(root.join(".gitignore")).unwrap();
        fs::write(&cached, "changed").unwrap();
        snapshot
            .pending
            .lock()
            .unwrap()
            .paths
            .insert(cached.clone());
        assert!(!snapshot.sync(true).iter().any(|c| c.path == cached));
    }

    #[test]
    fn ten_read_only_commands_and_lost_events() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let p = root.join("a");
        fs::write(&p, b"abc").unwrap();
        let mut index = Index::start(root.to_owned());
        let reads = index.reads;
        for _ in 0..10 {
            assert!(index.sync(false).is_empty())
        }
        assert_eq!((index.passes, index.reads), (1, reads));
        let time = fs::metadata(&p).unwrap().modified().unwrap();
        fs::write(&p, b"xyz").unwrap();
        fs::OpenOptions::new()
            .write(true)
            .open(&p)
            .unwrap()
            .set_modified(time)
            .unwrap();
        *index.pending.lock().unwrap() = Pending {
            lost: true,
            ..Default::default()
        };
        let changes = index.sync(true);
        assert!(index.degraded);
        assert_eq!(changes.len(), 1);
        assert_eq!(changes[0].old.as_deref(), Some(&b"abc"[..]));
    }
    #[test]
    fn reconcile_directory_move_and_ignored_tree_without_watcher() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::create_dir(root.join("a")).unwrap();
        for k in 0..32 {
            fs::write(root.join(format!("a/{k}")), [255, k]).unwrap()
        }
        let mut index = Index::start(root.to_owned());
        index.watcher = None;
        fs::rename(root.join("a"), root.join("b")).unwrap();
        fs::create_dir(root.join("target")).unwrap();
        fs::write(root.join("target/log"), "ignored").unwrap();
        let changes = index.sync(true);
        assert_eq!(changes.len(), 64);
        assert_eq!(changes.iter().filter(|c| c.old.is_some()).count(), 32);
        assert_eq!(changes.iter().filter(|c| c.new.is_some()).count(), 32);
    }
    #[test]
    fn watcher_collects_real_writes_without_a_walk() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        let p = root.join("file");
        fs::write(&p, "one").unwrap();
        let mut index = Index::start(root);
        fs::write(&p, "two").unwrap();
        for _ in 0..150 {
            if let Some(change) = index.sync(false).pop() {
                assert_eq!(change.old.unwrap(), b"one");
                assert_eq!(index.passes, 1);
                return;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        panic!("missing native notification");
    }
}
