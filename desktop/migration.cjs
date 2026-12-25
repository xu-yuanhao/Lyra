const path = require("node:path"),
  fs = require("node:fs/promises"),
  { randomUUID } = require("node:crypto");
const { msg } = require("./locale.cjs");
const libraries = new Map();
function library(home) {
  if (!libraries.has(home)) libraries.set(home, createLibrary(home));
  return libraries.get(home);
}
function createLibrary(home) {
  let queue = Promise.resolve(),
    cache,
    pending = 0;
  const listeners = new Set();
  const journal = path.join(home, "browser-visits.jsonl");
  const key = (row) => row.kind + row.url;
  function enqueue(work) {
    const next = queue.then(work);
    queue = next.catch(() => {});
    return next;
  }
  async function load() {
    if (cache) return cache;
    const map = new Map();
    try {
      const rows = JSON.parse(await fs.readFile(file, "utf8"));
      for (const r of rows.reverse()) map.set(key(r), r);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    const lines = await fs.readFile(journal, "utf8").catch((e) => {
      if (e.code !== "ENOENT") throw e;
      return "";
    });
    for (const line of lines.split("\n")) {
      if (!line) continue;
      let row;
      try {
        row = JSON.parse(line);
      } catch {
        continue;
      }
      map.delete(key(row));
      map.set(key(row), row);
      pending++;
    }
    return (cache = map);
  }
  const rowsOf = (map) => Array.from(map.values()).reverse();

  const file = path.join(home, "browser-library.json");
  return {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    read() {
      return enqueue(async () => rowsOf(await load()));
    },
    visit(row) {
      return enqueue(async () => {
        const map = await load();
        if (pending >= 500) {
          await this.save(rowsOf(map));
          await fs.unlink(journal);
          pending = 0;
        }
        await fs.appendFile(journal, "\n" + JSON.stringify(row), {
          mode: 0o600,
        });
        pending++;
        map.delete(key(row));
        map.set(key(row), row);
      });
    },
    update(change) {
      return enqueue(async () => {
        const old = rowsOf(await load());
        const rows = change(old);
        // Flush before deleting so replay cannot resurrect a removed visit.
        if (pending) {
          await this.save(old);
          await fs.unlink(journal);
          pending = 0;
        }
        await this.save(rows);
        cache = new Map(
          rows
            .slice()
            .reverse()
            .map((r) => [key(r), r]),
        );
        for (const fn of listeners) fn(rows);
      });
    },
    async save(rows) {
      const next = file + "." + randomUUID();
      await fs.writeFile(next, JSON.stringify(rows), { mode: 0o600 });
      await fs.rename(next, file);
    },
  };
}
function migration(call, home, owner) {
  const store = library(home);
  let pending,
    writing = false;
  const fail = () => {
    throw Error(msg("dotImports.failed"));
  };
  return async (req, signal) => {
    const live = () => {
      if (signal.aborted) fail();
    };
    live();
    if (writing) fail();
    writing = true;
    try {
      if (req.action === "sources") {
        const { sources } = await call("agent.import.listSources", {});
        return sources.map((x) => ({ id: x.id, label: x.label }));
      }
      if (req.action === "cancel") {
        pending = null;
        return;
      }
      if (req.action === "preview") {
        pending = null;
        const ticket = randomUUID();
        if (req.source === "browser") {
          const pick = await require("electron").dialog.showOpenDialog(
            owner(),
            {
              properties: ["openFile", "multiSelections"],
              title: msg("pickBookmarks"),
            },
          );
          if (pick.canceled) return;
          live();
          const rows = await new Promise((resolve, reject) => {
            const worker = new (require("node:worker_threads").Worker)(
              path.join(__dirname, "browser-import.cjs"),
              { workerData: pick.filePaths },
            );
            worker.once("message", resolve);
            worker.once("error", reject);
            worker.once("exit", () => reject(Error(msg("dotImports.failed"))));
          });
          live();
          const urls = new Map(rows.map((r) => [r.kind + r.url, r]));
          const existing = await store.read();
          for (const r of existing) urls.delete(r.kind + r.url);
          const groups = ["bookmark", "history"]
            .map((kind) => ({
              kind,
              rows: [...urls.values()].filter((r) => r.kind === kind),
            }))
            .filter((g) => g.rows.length);
          pending = { ticket, groups, signal };
          return {
            ticket,
            items: groups.map((g, i) => ({
              index: i,
              name: String(g.rows.length),
              kind: g.kind,
              ready: true,
            })),
          };
        }
        if (
          !["codex", "claude", "cursor", "opencode", "zed"].includes(req.source)
        )
          fail();
        const d = await call("agent.import.detect", {
          sourceId: req.source,
          scopeFilter: req.projectId || "global",
        });
        live();
        if (!d.selective) fail();
        const root = req.projectId
          ? (await call("agent.projects.list")).projects.find(
              (p) => p.id === req.projectId && p.available,
            )?.path
          : null;
        if (req.projectId && !root) fail();
        const items = d.candidates.map((c, index) => ({
          index,
          name: c.targetId,
          kind: c.kind,
          ready:
            c.selectable === true &&
            (root ? c.projectRoot === root : !c.projectRoot),
          project: c.projectRoot ? path.basename(c.projectRoot) : "",
        }));
        pending = { ticket, items, signal, detectionId: d.detectionId };
        return {
          ticket,
          items: items.filter((x) =>
            root
              ? d.candidates[x.index].projectRoot === root
              : !d.candidates[x.index].projectRoot,
          ),
        };
      }
      if (
        req.action !== "commit" ||
        !pending ||
        pending.signal !== signal ||
        pending.ticket !== req.ticket ||
        !Array.isArray(req.selected) ||
        !req.selected.length
      )
        fail();
      const selected = [...new Set(req.selected)],
        p = pending;
      pending = null;
      if (
        selected.some(
          (i) =>
            !Number.isSafeInteger(i) || !(p.groups?.[i] || p.items?.[i]?.ready),
        )
      )
        fail();
      if (p.groups) {
        const rows = selected.flatMap((i) => p.groups[i].rows);
        await store.update((old) => {
          live();
          const seen = new Set(old.map((r) => r.kind + r.url));
          return [...rows.filter((r) => !seen.has(r.kind + r.url)), ...old];
        });
        return { count: rows.length, failed: 0 };
      }
      const r = await call("agent.import.sync", {
        detectionId: p.detectionId,
        selected,
      });
      const count = r.results.filter((x) => x.status === "imported").length;
      return { count, failed: selected.length - count };
    } finally {
      writing = false;
    }
  };
}
module.exports = { migration, library };
