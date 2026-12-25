// The durable inbox is authoritative. OS delivery is best effort and only for new events.
function systemNotices(Notification, activate) {
  const live = new Map();
  function dismiss(id) {
    const n = live.get(id);
    if (!n) return;
    live.delete(id);
    try {
      n.close();
    } catch {}
  }
  function sync(snapshot, fresh) {
    const unread = new Set(
      snapshot.rows.filter((r) => !r.read).map((r) => r.id),
    );
    for (const id of live.keys()) if (!unread.has(id)) dismiss(id);
    if (!fresh || !unread.has(fresh.id) || live.has(fresh.id)) return;
    try {
      if (!Notification.isSupported()) return;
      const n = new Notification({
        title: require("./locale.cjs").localTitle(fresh.title),
        body: fresh.label,
        timeoutType: "default",
      });
      const forget = () => {
        if (live.get(fresh.id) === n) live.delete(fresh.id);
      };
      n.once("click", () => {
        forget();
        activate(fresh.id);
      });
      n.once("close", forget);
      n.once("failed", forget);
      live.set(fresh.id, n);
      n.show();
    } catch {
      live.delete(fresh.id);
    }
  }
  return {
    sync,
    dispose() {
      for (const id of live.keys()) dismiss(id);
    },
  };
}
module.exports = { systemNotices };
