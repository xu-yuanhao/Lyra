const { msg } = require("./locale.cjs");
module.exports = function skills(call, pick) {
  let busy = false;
  function valid(ok) {
    if (!ok) throw Error(msg("prefInvalid"));
  }
  return async function run(action, d = {}) {
    valid(!busy);
    busy = true;
    try {
      const id = d.id;
      const request = (method, args = {}) =>
        call("agent.skills." + method, args);
      if (action === "list")
        return (await request("list")).skills.map(
          ({ id, name, description, active, version }) => ({
            id,
            name,
            description,
            active,
            version,
          }),
        );
      if (action === "folder" || action === "file") {
        const sourcePath = await pick(action);
        if (!sourcePath) return false;
        if (action === "file")
          valid(
            /^(skill\.md|.+\.zip)$/i.test(
              require("node:path").basename(sourcePath),
            ),
          );
        await request("installFromLocal", { sourcePath });
        return true;
      }
      if (action === "git") {
        const u = URL.parse(d.url);
        valid(
          u?.protocol === "https:" &&
            !u.username &&
            !u.password &&
            !u.search &&
            !u.hash,
        );
        const ref = d.ref?.trim(),
          subdir = d.subdir?.trim();
        valid(!ref || /^[\w][\w./-]*$/.test(ref));
        valid(
          !subdir ||
            (!/[:\\]/.test(subdir) &&
              subdir.split("/").every((x) => x && x !== ".." && x !== ".")),
        );
        await request("installFromGit", {
          url: u.href,
          ref: ref || undefined,
          subdir: subdir || undefined,
        });
        return true;
      }
      if (action === "search") {
        valid(typeof d.query === "string" && d.query.length <= 200);
        const { store } = await request("refreshStore", {
          query: d.query.trim(),
        });
        return store.index.skills.map(
          ({ id, name, description, version, sourceRegistry }) => ({
            id,
            name,
            description,
            version,
            sourceRegistry,
          }),
        );
      }
      valid(typeof id === "string" && id.length > 0);
      if (action === "store") {
        await request("installFromStore", { skillId: id });
        return true;
      }
      const { skill } = await request("inspect", { skillId: id });
      if (action === "detail") {
        const {
          name,
          version,
          description,
          permissions,
          prompt,
          sourceFingerprint,
          source,
          toolPaths,
          toolCapabilities,
        } = skill;
        return {
          id,
          name,
          version,
          description,
          permissions,
          prompt,
          sourceFingerprint,
          source: source.path || source.url || source.skillId || source.kind,
          toolPaths,
          toolCapabilities,
        };
      }
      if (action === "edit") {
        valid(
          typeof d.prompt === "string" &&
            d.prompt.trim() &&
            d.fingerprint === skill.sourceFingerprint,
        );
        await request("edit", {
          skillId: id,
          prompt: d.prompt,
          fingerprint: d.fingerprint,
        });
        return true;
      }
      if (action === "delete") {
        await request("uninstall", { skillId: id });
        return true;
      }
      valid(action === "toggle" && typeof d.active === "boolean");
      await request(d.active ? "activate" : "deactivate", { skillId: id });
      return true;
    } finally {
      busy = false;
    }
  };
};
