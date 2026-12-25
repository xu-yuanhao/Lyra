const {
  parentPort,
  workerData: { bytes, format },
} = require("node:worker_threads");
let budget = 2_000_000,
  left = 30000,
  clipped = false;
const pages = [];
function value(x) {
  if (x instanceof Uint8Array) return "BLOB (" + x.length + ")";
  const raw = x === null ? "NULL" : String(x ?? "");
  const s = raw.slice(0, Math.max(0, Math.min(8192, budget)));
  budget -= s.length;
  if (raw.length > s.length) {
    clipped = true;
    return s + "…";
  }
  return s;
}
function page(name, columns = []) {
  const p = {
    name: value(name),
    columns: columns.slice(0, 128).map(value),
    rows: [],
  };
  if (columns.length > 128) clipped = true;
  pages.push(p);
  return (row) => {
    if (p.rows.length >= 1000 || left < row.length || budget <= 0) {
      clipped = true;
      return false;
    }
    left -= row.length;
    p.rows.push(Array.from(row, value));
    return true;
  };
}
async function database() {
  if (Buffer.from(bytes.subarray(0, 16)).toString() !== "SQLite format 3\0")
    throw Error();
  const SQL = await require("sql.js")();
  const db = new SQL.Database(bytes);
  try {
    db.run(
      "PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY",
    );
    const tables =
      db.exec(
        "SELECT name FROM pragma_table_list WHERE schema='main' AND type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name LIMIT 101",
      )[0]?.values ?? [];
    if (tables.length > 100) clipped = true;
    for (const [name] of tables.slice(0, 100)) {
      const stmt = db.prepare(
        'SELECT * FROM "' + name.replaceAll('"', '""') + '" LIMIT 1001',
      );
      try {
        const add = page(name, stmt.getColumnNames());
        while (stmt.step())
          if (!add(stmt.get(null, { useBigInt: true }).slice(0, 128))) break;
      } finally {
        stmt.free();
      }
    }
  } finally {
    db.close();
  }
}
function office() {
  let size = 0;
  const files = require("fflate").unzipSync(bytes, {
    filter: (e) => {
      if (
        !/^(word\/document|ppt\/slides\/slide\d+|xl\/(sharedStrings|workbook|_rels\/workbook\.xml\.rels|worksheets\/sheet\d+))\.xml$/.test(
          e.name,
        ) &&
        e.name !== "ppt/presentation.xml" &&
        e.name !== "ppt/_rels/presentation.xml.rels" &&
        e.name !== "xl/_rels/workbook.xml.rels"
      )
        return false;
      if ((size += e.originalSize) > 24 * 1024 * 1024) throw Error();
      return true;
    },
  });
  const { DOMParser } = require("@xmldom/xmldom");
  function xml(path) {
    const raw = new TextDecoder().decode(files[path]);
    if (/<!DOCTYPE|<!ENTITY/i.test(raw)) throw Error();
    return new DOMParser().parseFromString(raw, "application/xml");
  }
  const all = (node, key) => Array.from(node.getElementsByTagNameNS("*", key));
  const text = (node) =>
    all(node, "t")
      .map((t) => t.textContent)
      .join("");
  if (format === "xlsx") {
    const strings = files["xl/sharedStrings.xml"]
      ? all(xml("xl/sharedStrings.xml"), "si").map(text)
      : [];
    const links = new Map(
      files["xl/_rels/workbook.xml.rels"]
        ? all(xml("xl/_rels/workbook.xml.rels"), "Relationship").map((r) => [
            r.getAttribute("Id"),
            r.getAttribute("Target").split("/").pop(),
          ])
        : [],
    );
    for (const [index, sheet] of all(
      xml("xl/workbook.xml"),
      "sheet",
    ).entries()) {
      const file =
        "xl/worksheets/" +
        (links.get(sheet.getAttribute("r:id")) ??
          "sheet" + (index + 1) + ".xml");
      if (!files[file]) continue;
      const add = page(sheet.getAttribute("name"));
      for (const row of all(xml(file), "row")) {
        const cells = [];
        for (const c of all(row, "c")) {
          const col =
            [...(c.getAttribute("r") ?? "").replace(/\d/g, "")].reduce(
              (a, x) => a * 26 + x.charCodeAt(0) - 64,
              0,
            ) - 1;
          if (col >= 128) {
            clipped = true;
            continue;
          }
          const type = c.getAttribute("t"),
            v = all(c, "v")[0]?.textContent;
          cells[col < 0 ? cells.length : col] =
            type === "s"
              ? strings[Number(v)]
              : type === "inlineStr"
                ? text(c)
                : (v ?? all(c, "f")[0]?.textContent);
        }
        if (!add(cells)) break;
      }
    }
  } else {
    let names = Object.keys(files)
      .filter((k) =>
        format === "docx"
          ? k === "word/document.xml"
          : k.startsWith("ppt/slides/"),
      )
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    // Slide parts retain their filenames when a presentation is reordered.
    if (
      format === "pptx" &&
      files["ppt/presentation.xml"] &&
      files["ppt/_rels/presentation.xml.rels"]
    ) {
      const targets = new Map();
      for (const rel of all(
        xml("ppt/_rels/presentation.xml.rels"),
        "Relationship",
      )) {
        if (rel.getAttribute("TargetMode") === "External") continue;
        const target = rel.getAttribute("Target") || "";
        const part = target.startsWith("/")
          ? target.slice(1)
          : "ppt/" + target.replace(/^\.\//, "");
        if (/^ppt\/slides\/slide\d+\.xml$/.test(part) && files[part])
          targets.set(rel.getAttribute("Id"), part);
      }
      const list = all(xml("ppt/presentation.xml"), "sldIdLst")[0];
      if (!list) throw Error("Missing slide list");
      names = all(list, "sldId").map((slide) => {
        const id = Array.from(slide.attributes).find(
          (a) =>
            a.localName === "id" && a.namespaceURI?.endsWith("/relationships"),
        )?.value;
        const part = targets.get(id);
        if (!part) throw Error("Missing slide relationship");
        return part;
      });
    }
    for (const [i, path] of names.entries()) {
      const add = page(String(i + 1));
      for (const p of all(xml(path), "p")) {
        const s = text(p);
        if (s && !add([s])) break;
      }
    }
  }
  if (!pages.length) throw Error();
}
(async () => {
  if (format === "sqlite") await database();
  else office();
  parentPort.postMessage(
    Buffer.from(
      JSON.stringify({
        pages,
        clipped,
        grid: ["xlsx", "sqlite"].includes(format),
      }),
    ),
  );
})().catch(() => parentPort.postMessage(null));
