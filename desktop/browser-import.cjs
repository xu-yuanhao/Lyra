const { workerData, parentPort } = require("node:worker_threads");
const fs = require("node:fs");
const rows = [];
function add(kind, raw, title) {
  const u = typeof raw === "string" && raw.length < 8192 && URL.parse(raw);
  if (
    !u ||
    !["http:", "https:"].includes(u.protocol) ||
    u.username ||
    u.password
  )
    return;
  if (rows.length >= 100000) throw Error("Import limit exceeded");
  rows.push({
    kind,
    title: String(title || u.hostname).slice(0, 300),
    url: u.href,
  });
}
function json(o, depth = 0, history = false) {
  if (!o || typeof o !== "object" || depth > 40) return;
  if (o.url || o.uri)
    add(
      history || o.last_visit_time || o.time_usec ? "history" : "bookmark",
      o.url || o.uri,
      o.title || o.name,
    );
  for (const [k, v] of Object.entries(o))
    if (typeof v === "object")
      json(v, depth + 1, history || /history/i.test(k));
}
const decode = (s) =>
  s
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
for (const file of workerData) {
  const fd = fs.openSync(file, "r"),
    head = Buffer.alloc(16);
  try {
    fs.readSync(fd, head, 0, 16, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (head.toString().startsWith("SQLite format 3")) {
    const db = new (require("node:sqlite").DatabaseSync)(file, {
      readOnly: true,
      allowExtension: false,
    });
    try {
      const tables = new Set(
        db
          .prepare("SELECT name FROM sqlite_master WHERE type='table'")
          .all()
          .map((x) => x.name),
      );
      const collect = (kind, q) => {
        for (const r of db.prepare(q).iterate()) add(kind, r.url, r.title);
      };
      if (tables.has("urls"))
        collect(
          "history",
          "SELECT url,title FROM urls ORDER BY last_visit_time DESC LIMIT 100000",
        );
      else if (tables.has("moz_places")) {
        if (tables.has("moz_bookmarks"))
          collect(
            "bookmark",
            "SELECT p.url,b.title FROM moz_bookmarks b JOIN moz_places p ON p.id=b.fk WHERE b.type=1",
          );
        collect(
          "history",
          "SELECT url,title FROM moz_places WHERE visit_count>0 ORDER BY last_visit_date DESC LIMIT 100000",
        );
      } else if (tables.has("history_items"))
        collect(
          "history",
          "SELECT i.url,v.title FROM history_items i JOIN history_visits v ON i.id=v.history_item ORDER BY v.visit_time DESC LIMIT 100000",
        );
      else throw Error("Unsupported database");
    } finally {
      db.close();
    }
  } else {
    if (fs.statSync(file).size > 64 * 1024 * 1024)
      throw Error("Import limit exceeded");
    const text = fs
      .readFileSync(file, "utf8")
      .replace(/^\uFEFF/, "")
      .trim();
    if (/^[{\[]/.test(text)) json(JSON.parse(text));
    else
      for (const m of text.matchAll(
        /<a\s+[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([^<]*)<\/a>/gi,
      ))
        add("bookmark", decode(m[1]), decode(m[2]));
  }
}
parentPort.postMessage(rows);
