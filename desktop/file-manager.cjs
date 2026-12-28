const { msg } = require("./locale.cjs");
const path = require("node:path"),
  fs = require("node:fs/promises"),
  { randomUUID } = require("node:crypto");
async function ensureFree(file) {
  try {
    await fs.lstat(file);
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
  throw Error(msg("fileExistsAlready"));
}
const names = {
  home: msg("home"),
  desktop: msg("desktop"),
  downloads: msg("downloads"),
  documents: msg("documents"),
  pictures: msg("pictures"),
  music: msg("music"),
  videos: msg("videos"),
  trash: msg("trash"),
};
let preferences = Promise.resolve();
function serialize(fn) {
  const result = preferences.then(fn);
  preferences = result.catch(() => {});
  return result;
}
module.exports = function manager(call, home, active, notify, initial, quote) {
  const root = { storageRoot: path.join(home, "file-manager") };
  let transfer;
  let places,
    current=initial?.folder,
    listing = [],
    parent,
    subscription,
    timer,
    epoch = 0,
    refs = new Map(),
    seq = 0,
    document,
    busy = false,
    query = "",
    limit = 80,
    hidden = !!initial?.name?.startsWith("."),
    truncated = false;
  const core = (name, args = root) => call("files." + name, args);
  function pause() {
    epoch++;
    clearTimeout(timer);
    const subscriptionId = subscription;
    subscription = undefined;
    if (subscriptionId)
      void core("unsubscribe_directory", { subscriptionId }).catch(() => {});
  }
  function patch(e) {
    if (!subscription || e.subscriptionId !== subscription) return;
    clearTimeout(timer);
    const deliver = () => {
      if (!active() || e.subscriptionId !== subscription) return;
      if (busy) timer = setTimeout(deliver, 200);
      else notify();
    };
    timer = setTimeout(deliver, 180);
  }
  async function remember(folder, favorite) {
    await serialize(async () => {
      const name = favorite ? "favorites" : "recent_locations",
        field = favorite ? "favorites" : "recentLocations";
      const items = (await core("read_" + name))[field];
      const filtered = items.filter((x) => x.path !== folder);
      const item = {
        id: randomUUID(),
        path: folder,
        title: path.basename(folder) || folder,
        ...(favorite
          ? { kind: "path" }
          : { lastOpenedAt: new Date().toISOString() }),
      };
      if (!favorite || filtered.length === items.length) filtered.unshift(item);
      const result = await core("write_" + name, {
        ...root,
        [field]: favorite ? filtered : filtered.slice(0, 12),
      });
      places[field] = result[field];
    });
  }
  async function load(folder, rememberVisit = false) {
    const version = epoch;
    if (!places) places = await core("read_home");
    if (!folder)
      folder = places.systemLocations.find((x) => x.specialId === "home")?.path;
    if (!folder) throw Error(msg("cannotOpenHomeFolder"));
    let data, watch;
    if (folder === "trash") data = await core("read_trash");
    else {
      data = await core("read_directory", { path: folder });
      if (version === epoch && active())
        watch = await core("subscribe_directory", { path: folder }).catch(
          () => undefined,
        );
    }
    if (version !== epoch || !active()) {
      if (watch)
        await core("unsubscribe_directory", {
          subscriptionId: watch.subscriptionId,
        });
      throw Error(msg("tabChanged"));
    }
    pause();
    subscription = watch?.subscriptionId;
    current = folder === "trash" ? folder : data.location.path || folder;
    listing = data.entries;
    if(initial?.name){
      const index=listing.findIndex(e=>e.name===initial.name);
      if(index>0)listing.unshift(...listing.splice(index,1));
      initial=undefined;
    }
    parent = data.parentPath;
    document = undefined;
    query = "";
    truncated = false;
    if (rememberVisit) {
      limit = 80;
      if (folder !== "trash") await remember(current, false).catch(() => {});
    }
  }
  function view() {
    refs = new Map();
    function ref(obj) {
      const id = String(++seq);
      refs.set(id, obj);
      return id;
    }
    const navigation = [];
    function place(group, title, obj) {
      navigation.push({
        group,
        specialId: obj.specialId,
        title,
        id: ref(obj),
        selected: current === obj.path,
        device: obj.device,
      });
    }
    for (const x of places.systemLocations)
      if (x.path || x.specialId === "trash")
        place("locations", names[x.specialId] || x.title, {
          specialId: x.specialId,
          path: x.specialId === "trash" ? "trash" : x.path,
        });
    for (const x of places.favorites)
      if (path.isAbsolute(x.path))
        place("favorites", x.title, { path: x.path });
    for (const x of places.disks)
      place("drives", x.title + " · " + x.mountPath, {
        path: x.mountPath,
        device: x.canEject ? "eject" : undefined,
        disk: x,
      });
    for (const x of places.devices)
      if (x.canMount) place("devices", x.title, { device: "mount", disk: x });
    for (const x of places.recentLocations
      .filter(
        (x) =>
          x.path !== current &&
          !places.favorites.some((f) => f.path === x.path) &&
          !places.systemLocations.some((f) => f.path === x.path),
      )
      .slice(0, 6))
      place("recent", x.title, { path: x.path });
    const trash = current === "trash";
    const rows = [];
    let more = false;
    for (const entry of listing) {
      if (!hidden && entry.isHidden && !trash) continue;
      if (rows.length >= limit) {
        more = true;
        break;
      }
      const folder = entry.kind === "directory";
      rows.push({
        id: ref({ entry }),
        key: trash ? entry.id : entry.name,
        name: entry.name,
        folder,
        size: entry.sizeBytes,
        detail: entry.detail || entry.originalPath || entry.modifiedAt,
      });
    }
    return {
      navigation,
      rows,
      more,
      truncated,
      hidden,
      query,
      trash,
      folder: trash
        ? msg("trash")
        : current.replace(/^\\\\\?\\(?=[a-z]:)/i, ""),
      specialId: trash
        ? "trash"
        : places.systemLocations.find((x) => x.path === current)?.specialId,
      title: trash
        ? msg("trash")
        : names[
            places.systemLocations.find((x) => x.path === current)?.specialId
          ] ||
          path.basename(current) ||
          current,
      parent: !!parent && !trash,
      parentLabel: parent
        ? path.basename(parent) || path.parse(parent).root
        : undefined,
      favorite: places.favorites.some((x) => x.path === current),
      paste: transfer?.name,
      version: ++seq,
      file: document && {
        name: document.name,
        content: document.content,
        format: document.format,
        bytes: document.bytes,
        ticket:document.ticket,
        editable:
          !!document.revision &&
          !document.readOnly &&
          !(
            document.content.includes("\r\n") &&
            /(^|[^\r])\n/.test(document.content)
          ),
      },
    };
  }
  async function run({ action, id, version, input } = {}) {
    if (busy || !active() || (action !== "start" && version !== seq))
      throw Error(msg("folderChangedRefreshIt"));
    busy = true;
    try {
      const item = refs.get(id),
        entry = item?.entry;
      const trash = current === "trash";
      const bad = () => {
        throw Error(msg("actionExpiredReopenTheFolder"));
      };
      const folder = () => {
        if (!current || trash || document) bad();
      };
      switch (action) {
        case "start":
          if (document || query) return view();
          if (places)
            Object.assign(
              places,
              await core("read_favorites"),
              await core("read_recent_locations"),
            );
          await load(current);
          break;
        case "refresh":
          places = await core("read_home");
          await load(current);
          break;
        case "reload":
          if (!document && !query) await load(current);
          break;
        case "place":
          if (!item?.path) bad();
          await load(item.path, true);
          break;
        case "up":
          if (!parent || trash) bad();
          await load(parent, true);
          break;
        case "back":
          if (document && query) {
            document = undefined;
            break;
          }
          await load(current);
          break;
        case "hidden":
          hidden = !hidden;
          break;
        case "more":
          limit += 80;
          break;
        case "favorite":
          folder();
          await remember(current, true);
          break;
        case "rename":
        case "new-file":
        case "new-folder":
          folder();
          if (
            typeof input !== "string" ||
            !input.trim() ||
            input.trim() !== input ||
            /[/\\\0]/.test(input) ||
            [".", ".."].includes(input) ||
            (process.platform === "win32" &&
              (/[<>:"|?*]|[. ]$/.test(input) ||
                /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(input)))
          )
            throw Error(msg("invalidName"));
          if (action === "rename") {
            if (
              query ||
              !entry?.path ||
              path.dirname(entry.path) !== current ||
              path.basename(entry.path) !== entry.name
            )
              bad();
            const dest = path.join(current, input);
            await ensureFree(dest);
            if (!active()) bad();
            await fs.rename(entry.path, dest);
          } else
            await core(
              action === "new-file" ? "create_file" : "create_folder",
              {
                parentPath: current,
                name: input,
              },
            ).catch(() => {
              throw Error(msg("cannotCreateItemCheckTheName"));
            });
          if (input.startsWith(".")) hidden = true;
          await load(current);
          break;
        case "paste": {
          folder();
          if (!transfer || query) bad();
          const source = transfer.path,
            dest = path.join(current, transfer.name);
          const st = await fs.lstat(source);
          if (
            st.isSymbolicLink() ||
            st.ino !== transfer.ino ||
            st.dev !== transfer.dev ||
            (await fs.realpath(source)) !== transfer.real
          )
            bad();
          const rel = path.relative(transfer.real, await fs.realpath(current));
          if (
            st.isDirectory() &&
            (!rel || (!path.isAbsolute(rel) && rel.split(path.sep)[0] !== ".."))
          )
            bad();
          await ensureFree(dest);
          if (!active()) bad();
          if (transfer.move) {
            await fs.rename(source, dest);
            transfer = undefined;
          } else
            await fs.cp(source, dest, {
              recursive: true,
              force: false,
              errorOnExist: true,
              verbatimSymlinks: true,
              filter: async (file) => {
                const item = await fs.lstat(file);
                if (!item.isFile() && !item.isDirectory())
                  throw Error(msg("symbolicLinksAndJunctionsAreNot"));
                return true;
              },
            });
          await load(current);
          break;
        }
        case "search": {
          folder();
          if (typeof input !== "string" || !input.trim() || input.length > 512)
            bad();
          const r = await core("search_text", {
            rootPath: current,
            query: input.trim(),
            limit: 200,
          });
          query = input.trim();
          truncated = r.truncated;
          limit = 80;
          listing = r.hits.map((h) => ({
            name: h.filePath + " · " + h.line,
            path: path.resolve(current, h.filePath),
            detail: h.preview,
            kind: "file",
          }));
          break;
        }
        case "quote":
        case "copy-path":
        case "copy":
        case "cut":
        case "open":
        case "trash": {
          folder();
          if (!entry?.path) bad();
          const file = entry.path;
          const relative = path.relative(current, file);
          if (
            !relative ||
            relative.startsWith(".." + path.sep) ||
            relative === ".." ||
            path.isAbsolute(relative) ||
            file !== file.trim()
          )
            bad();
          const realRelative = path.relative(
            await fs.realpath(current),
            await fs.realpath(file),
          );
          if (
            !realRelative ||
            realRelative === ".." ||
            realRelative.startsWith(".." + path.sep) ||
            path.isAbsolute(realRelative)
          )
            bad();
          const stat = await fs.lstat(file);
          if (stat.isSymbolicLink())
            throw Error(msg("symbolicLinksAndJunctionsAreNot"));
          if (!active()) bad();
          if(action==="quote" || action==="copy-path"){
            if(action==="quote")quote({path:file,name:entry.name,kind:stat.isDirectory()?"directory":"file"});
            else require("electron").clipboard.writeText(file);
            break;
          }
          if (action === "copy" || action === "cut") {
            if (
              query ||
              path.basename(file) !== entry.name ||
              path.dirname(relative) !== "." ||
              (!stat.isFile() && !stat.isDirectory())
            )
              bad();
            transfer = {
              path: file,
              name: entry.name,
              real: await fs.realpath(file),
              ino: stat.ino,
              dev: stat.dev,
              move: action === "cut",
            };
            break;
          }
          if (action === "trash") {
            if (
              query ||
              path.basename(file) !== entry.name ||
              path.dirname(relative) !== "."
            )
              bad();
            await core("move_to_trash", { ...root, paths: [file] });
            await load(current);
            break;
          }
          if (stat.isDirectory()) {
            await load(file, true);
            break;
          }
          const media = await require("./media.cjs")(file, stat);
          if (media) {
            pause();
            document = {
              ...media,
              path: file,
              name: path.basename(file),
              content: "",
            };
            if(media.ticket)require("./office/service.cjs").bind(document);
            break;
          }
          if (!stat.isFile() || stat.size > 512 * 1024)
            throw Error(msg("onlyTextFilesUpTo512"));
          const data = await core("read_text", { path: file });
          if (typeof data.content !== "string" || data.content.includes("\0"))
            throw Error(msg("cannotPreviewThisFileAsText"));
          pause();
          document = {
            ...data,
            path: file,
            name: path.basename(file),
            identity: stat.ino,
          };
          break;
        }
        case "save": {
          if (
            !document?.revision ||
            document.readOnly ||
            typeof input !== "string" ||
            Buffer.byteLength(input) > 512 * 1024
          )
            bad();
          const stat = await fs.lstat(document.path);
          if (!active() || !stat.isFile() || stat.ino !== document.identity)
            bad();
          if (input.includes("\0")) bad();
          if (document.content.includes("\r\n")) {
            if (/(^|[^\r])\n/.test(document.content))
              throw Error(msg("wkMixed"));
            input = input.replace(/\r?\n/g, "\r\n");
          }
          const result = await core("write_text", {
            path: document.path,
            content: input,
            expectedRevision: document.revision,
            encoding: document.encoding,
          });
          if (!result.ok) throw Error(msg("saveFailedCheckWhetherTheOriginal"));
          document.content = input;
          document.revision = result.revision;
          document.identity = (await fs.lstat(document.path)).ino;
          break;
        }
        case "restore":
        case "empty":
          if (!trash) bad();
          if (action === "restore") {
            if (!entry?.id) bad();
            await core("restore_from_trash", { ...root, itemIds: [entry.id] });
          } else {
            const latest = await core("read_trash");
            const ids = new Set(listing.map((x) => x.id));
            if (
              !active() ||
              latest.entries.length !== ids.size ||
              latest.entries.some((x) => !ids.has(x.id))
            )
              throw Error(msg("trashChangedRefreshAndConfirmAgain"));
            await core("empty_trash");
          }
          await load("trash");
          break;
        case "mount":
        case "eject": {
          if (item?.device !== action) bad();
          const { mountPath, devicePath, kind } = item.disk;
          if (action === "eject" && current?.startsWith(mountPath))
            throw Error(msg("switchToAnotherDriveFirst"));
          await core(action + "_device", { mountPath, devicePath, kind });
          places = await core("read_home");
          break;
        }
        default:
          bad();
      }
      return view();
    } catch (e) {
      if (e.code && ["rename", "copy", "paste", "cut"].includes(action))
        throw Error(msg("fileTransferFailed"));
      throw e;
    } finally {
      busy = false;
    }
  }
  return { pause, patch, run };
};
