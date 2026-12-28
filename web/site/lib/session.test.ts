import assert from "node:assert/strict";
import test from "node:test";
import { createSessionHost } from "../preview/host";

test("conversation state belongs to one page and never creates a model response", async () => {
  const { chat } = createSessionHost(true);
  const { id } = await chat.send!(null, undefined, "你好 Lyra", []);
  const other = await chat.send!(null, undefined, "Second", []);
  await chat.send!(id, undefined, "第二条消息", []);
  assert.deepEqual(
    (await chat.page!(id)).messages.map((m) => [m.role, m.text]),
    [
      ["user", "你好 Lyra"],
      ["user", "第二条消息"],
    ],
  );
  assert.equal((await chat.open!(other.id))?.messages.length, 1);
  assert.equal((await chat.history!("第二条")).rows[0].id, id);
  assert.equal((await createSessionHost(false).chat.history!()).rows.length, 0);
  await assert.rejects(chat.terminal!(), /桌面版/);
  await assert.rejects(chat.send!(null, undefined, "files", ["id"]));
});
test("delete confirmation expires on change and cannot cross conversations", async () => {
  const { chat } = createSessionHost(false);
  const { id: sessionId } = await chat.send!(null, undefined, "One", []);
  const b = await chat.send!(null, undefined, "Two", []);
  const plan = await chat.deleteSession!({ action: "prepare", sessionId });
  assert.ok(plan.kind === "ready");
  const commit = { action: "commit" as const, sessionId, token: plan.token };
  assert.equal(
    (await chat.deleteSession!({ ...commit, sessionId: b.id })).kind,
    "error",
  );
  await chat.updateChat!(sessionId, "rename", "Changed");
  assert.equal((await chat.deleteSession!(commit)).kind, "error");
  assert.equal((await chat.history!()).rows.length, 2);
});
