const { msg } = require("./locale.cjs");
const fs = require("node:fs/promises"),
  path = require("node:path");
const limit = 512 * 1024,
  batch = 100;
module.exports = function projectFiles(call, root, restored = [],known=new Map(), perform) {
  known.set("","folder");
  const pages = new Map();
  for (const key of restored) known.set(key, "file");
  let base;
  const versions = new Map();
  const git = require("./work-tools.cjs").git(call, root);
  const docs = new Map(),
    sessionId = require("node:crypto").randomUUID();
  let version = 0;
  function release(key) {
    const doc = docs.get(key);
    docs.delete(key);
    if (doc)
      return call("lsp.documents.close", { ...doc, content: "" }).catch(
        () => {},
      );
  }
  return async function read(action, args = {}) {
    if (action === "dispose-language")
      return Promise.all([...docs.keys()].map(release));
    if (action === "end-language") return release(args.path);
    if (action === "git-tools") return git(args);
    const { path: key, offset = 0 } = args;
    if (action === "search-files") {
      if (
        typeof args.query !== "string" ||
        !args.query.trim() ||
        args.query.length > 512
      )
        throw Error(msg("invalidProjectPath"));
      const result = await call("files.search_text", {
        rootPath: root,
        query: args.query.trim(),
        limit: 200,
      });
      const hits = [];
      for (const h of result.hits) {
        const rel = path.relative(root, path.resolve(root, h.filePath));
        if (
          !rel ||
          path.isAbsolute(rel) ||
          rel.split(path.sep)[0] === ".." ||
          rel.includes("\0") ||
          (process.platform === "win32" && rel.includes(":"))
        )
          continue;
        const id = rel.split(path.sep).join("/");
        known.set(id, "file");
        hits.push({ path: id, line: h.line, detail: h.preview });
      }
      return { hits, truncated: !!result.truncated };
    }
    if (action === "release-file") {
      versions.delete(key);
      return release(key);
    }
    const kind = known.get(key);
    if (!kind || !Number.isSafeInteger(offset) || offset < 0)
      throw Error(msg("invalidProjectPath"));
    base ??= await fs.realpath(root);
    let file = base;
    for (const segment of key ? key.split("/") : []) {
      file = path.join(file, segment);
      if ((await fs.lstat(file)).isSymbolicLink())
        throw Error(msg("symbolicLinksAndJunctionsAreNot"));
    }
    const rel = path.relative(base, await fs.realpath(file));
    if (path.isAbsolute(rel) || rel.split(path.sep)[0] === "..")
      throw Error(msg("pathOutsideProject"));
    if(action==="tree-action")return perform(file,kind,args);
    if (action === "list-files" && kind === "folder") {
      let rows = pages.get(key);
      if (!offset) {
        const { entries } = await call("files.read_directory", { path: file });
        rows = entries.flatMap(({ name, kind }) => {
          if (
            !name ||
            name === "." ||
            name === ".." ||
            name.includes("/") ||
            name.includes("\0") ||
            (process.platform === "win32" && /[\\:]/.test(name))
          )
            return [];
          const id = key ? key + "/" + name : name;
          return [
            { type: kind === "directory" ? "folder" : "file", name, path: id },
          ];
        });
        if (rows.length > batch) pages.set(key, rows);
        else pages.delete(key);
      }
      if (!rows) throw Error(msg("folderChangedRefreshIt"));
      const items = rows.slice(offset, offset + batch);
      for (const item of items) known.set(item.path, item.type);
      return { items, more: offset + items.length < rows.length };
    }
    if (action === "language" && kind === "file" && versions.has(key)) {
      const languageId = {
        ts: "typescript",
        tsx: "typescript",
        js: "javascript",
        jsx: "javascript",
        rs: "rust",
        py: "python",
        go: "go",
        java: "java",
        c: "c",
        cpp: "cpp",
        cs: "csharp",
        html: "html",
        css: "css",
        json: "json",
        lua: "lua",
        php: "php",
        rb: "ruby",
        vue: "vue",
        sh: "shell",
      }[path.extname(file).slice(1).toLowerCase()];
      const { line, column, content, op } = args;
      if (
        typeof languageId !== "string" ||
        typeof content !== "string" ||
        content.length > limit ||
        ![line, column].every(
          (n) => Number.isInteger(n) && n >= 0 && n <= limit,
        )
      )
        return null;
      const doc = {
        filePath: file,
        languageId,
        projectRoot: base,
        sessionId,
        version: ++version,
      };
      docs.set(key, doc);
      await call("lsp.documents.open", { ...doc, content });
      if (docs.get(key) !== doc) return null;
      return call(op === "hover" ? "lsp.hover" : "lsp.completion", {
        ...doc,
        line,
        column,
      });
    }
    if (!["preview-file", "save-file"].includes(action) || kind !== "file")
      throw Error(msg("unsupportedOperation"));
    const stat = await fs.stat(file);
    if (!stat.isFile()) throw Error(msg("onlyRegularFilesAreSupported"));
    if (action === "preview-file") {
      const media = await require("./media.cjs")(file, stat);
      if (media) {
        versions.delete(key);
        return media;
      }
    }
    const preview = versions.get(key);
    if (stat.size > limit) throw Error(msg("filesLargerThan512KiBCannot"));
    if (action === "save-file") {
      if (
        !preview ||
        preview.key !== key ||
        !preview.revision ||
        preview.content !== args.original ||
        typeof args.content !== "string" ||
        args.content.includes("\0") ||
        Buffer.byteLength(args.content) > limit
      )
        throw Error(msg("wkConflict"));
      const { revision, encoding, crlf } = preview;
      if (
        preview.content.includes("\r\n") &&
        /(^|[^\r])\n/.test(preview.content)
      )
        throw Error(msg("wkMixed"));
      const content = crlf
        ? args.content.replace(/\r?\n/g, "\r\n")
        : args.content;
      if (Buffer.byteLength(content) > limit)
        throw Error(msg("filesLargerThan512KiBCannot"));
      const result = await call("files.write_text", {
        path: file,
        content,
        encoding,
        expectedRevision: revision,
      });
      if (!result.ok) throw Error(msg("wkConflict"));
    }
    const { content, revision, encoding, readOnly } = await call(
      "files.read_text",
      { path: file },
    );
    if (readOnly) versions.delete(key);
    else
      versions.set(key, {
        key,
        revision,
        encoding,
        content,
        crlf: content?.includes("\r\n"),
      });
    if (typeof content !== "string" || content.includes("\0"))
      throw Error(msg("cannotPreviewBinaryFileOrUnsupported"));
    if (args.metadata === true && action === "preview-file") {
      return {
        content,
        editable:
          !!revision &&
          !readOnly &&
          !(content.includes("\r\n") && /(^|[^\r])\n/.test(content)),
      };
    }
    return content;
  };
};
