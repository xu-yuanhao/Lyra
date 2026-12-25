"use strict";
const ranges = new Set([28, 90, 365]);
const maxRange = 365;
function dayString(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}
function count(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw Error("dotUsage.readFailed");
  return value;
}
function project(snapshot, days) {
  const { scope, timeZone, range, totals, coverage, dailyBuckets } = snapshot || {};
  if (scope !== "device" || typeof timeZone !== "string" || range?.days !== maxRange ||
      !Array.isArray(dailyBuckets) || dailyBuckets.length !== maxRange ||
      !dayString(range.startDate) || !dayString(range.endDate) ||
      dailyBuckets[0]?.date !== range.startDate || dailyBuckets.at(-1)?.date !== range.endDate)
    throw Error("dotUsage.readFailed");
  const end = Date.parse(range.endDate + "T00:00:00Z");
  if (!Number.isFinite(end)) throw Error("dotUsage.readFailed");
  const buckets = dailyBuckets.slice(-days).map(({ date, reportedTokens, reportedTurns, active }, i) => {
    const expected = new Date(end - (days - 1 - i) * 86400000).toISOString().slice(0, 10);
    if (date !== expected || typeof active !== "boolean") throw Error("dotUsage.readFailed");
    const turns = count(reportedTurns), tokens = count(reportedTokens);
    if (!turns && tokens) throw Error("dotUsage.readFailed");
    return { date, tokens: turns ? tokens : null, active };
  });
  const eligible = count(coverage?.eligibleTurns), reported = count(coverage?.reportedTurns),
    incomplete = count(coverage?.incompleteTurns);
  if (reported > eligible || incomplete > reported) throw Error("dotUsage.readFailed");
  const metric = (key) => { const n = count(totals?.[key]); return reported ? n : null; };
  return { timeZone, start: buckets[0].date, end: buckets.at(-1).date,
    buckets, activeDays: buckets.reduce((n, b) => n + Number(b.active), 0),
    all: { sessions: count(totals?.sessions), activeDays: count(totals?.activeDays),
      input: metric("inputTokens"), output: metric("outputTokens"),
      cacheRead: metric("cacheReadTokens"), cacheWrite: metric("cacheWriteTokens"),
      reported, eligible, incomplete } };
}
function createDotUsageHandler({ call, msg = (key) => key, now = Date.now,
    getTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone }) {
  let generation = 0, cached, pending;
  function invalidate() { ++generation; cached = pending = undefined; }
  async function handle(request) {
    if (!request || Object.getPrototypeOf(request) !== Object.prototype ||
        Object.keys(request).some((key) => !["action", "days"].includes(key)) ||
        request.action !== "read" || !ranges.has(request.days))
      throw Error(msg("dotUsage.invalidRequest"));
    try {
      const tz = getTimeZone(), t = now();
      const date = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: tz }).format(t);
      const key = tz + ":" + date;
      if (!cached || cached.key !== key || t < cached.at || t - cached.at >= 30000) {
        if (pending?.key !== key) {
          const version = generation;
          const entry = { key, promise: undefined };
          entry.promise = Promise.resolve().then(() => call("agent.usage.read", { timeZone: tz, rangeDays: maxRange }))
            .then((raw) => {
              project(raw, maxRange); // never keep malformed or unrecognized protocol data
              if (version === generation && pending === entry) cached = { key, at: now(), raw };
              return raw;
            }).finally(() => { if (pending === entry) pending = undefined; });
          pending = entry;
        }
        const newRaw = await pending.promise;
        return project(newRaw, request.days);
      }
      return project(cached.raw, request.days);
    } catch { throw Error(msg("dotUsage.readFailed")); }
  }
  handle.invalidate = invalidate;
  return handle;
}
module.exports = { createDotUsageHandler };
