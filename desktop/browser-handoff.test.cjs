const test = require("node:test"),
  assert = require("node:assert/strict");
const { attach } = require("./workspace-agent.cjs");
function fixture() {
  const t = {
      id: "tab",
      kind: "browser",
      manual: true,
      controlEpoch: 3,
      view: { webContents: { isDestroyed: () => false } },
    },
    tabs = new Map([[t.id, t]]);
  const events = [],
    owner = { sessionId: "s", turnId: "a", toolCallId: "op" };
  const agent = attach({
    tabs,
    active: () => t.id,
    pending: () => false,
    disposed: () => false,
    manualControl: (tab, value) => {
      tab.manual = value;
      tab.controlEpoch++;
    },
    call: async (name, args) => events.push({ name, args }),
  });
  const entry = agent.handoff({ runtimeCancellation: owner });
  const answer = {
    ...owner,
    tabId: entry.tabId,
    handoffId: entry.needsUserAction.handoffId,
    decision: "continue_agent",
  };
  return { agent, owner, t, tabs, events, answer };
}
test("handoff is bound to the originating tab, task, and control epoch", () => {
  const { agent, owner, t, answer } = fixture();
  assert.equal(
    agent.handoff({ runtimeCancellation: { ...owner, sessionId: "other" } })
      .status,
    "blocked",
  );
  assert.equal(
    agent.resolveHandoff({ ...answer, turnId: "wrong" }).status,
    "blocked",
  );
  assert.ok(t.manual);
  t.controlEpoch++;
  assert.equal(agent.resolveHandoff(answer).status, "blocked");
  assert.ok(t.manual);
});
test("return before clarification delivery registers exactly one answer", async () => {
  const { agent, owner, t, events, answer } = fixture();
  await agent.releaseManual(t);
  assert.equal(events.length, 0);
  agent.lifecycle({
    ...owner,
    kind: "clarificationRequested",
    i18nKey: "browserHandoff",
    clarificationId: "g",
  });
  await agent.releaseManual(t);
  assert.equal(events.length, 1);
  assert.equal(events[0].args.clarificationId, "g");
  assert.equal(agent.resolveHandoff(answer).ok, true);
  assert.equal(t.manual, false);
  assert.equal(agent.resolveHandoff(answer).status, "blocked");
});
test("no resume after cancellation, task finish, tab closure or switch", () => {
  for (const reason of ["cancel", "finish", "close", "switch"]) {
    const { agent, t, tabs, events, answer, owner } = fixture();
    if (reason === "close") {
      agent.abandon(t);
      assert.equal(events[0].name, "agent.turn.cancel");
    }
    if (reason === "switch") tabs.delete(t.id);
    if (reason === "cancel") agent.lifecycle({ ...owner, state: "cancelled" });
    if (reason === "finish")
      agent.lifecycle({ ...owner, kind: "turnFinished" });
    assert.equal(agent.resolveHandoff(answer).status, "blocked");
    assert.ok(t.manual);
  }
});

test("page citations use the same tab identity as browser actions and expire with the tab",()=>{
  const {agent,t,tabs,answer}=fixture();
  assert.equal(agent.citationId(t),answer.tabId);
  assert.notEqual(answer.tabId,t.id);
  t.env="temporary";
  assert.equal(agent.citationId(t),undefined);
  t.env="default";
  tabs.delete(t.id);
  assert.equal(agent.citationId(t),undefined);
  const replacement={...t};
  tabs.set(t.id,replacement);
  assert.notEqual(agent.citationId(replacement),answer.tabId);
});

test("a finished tool cannot keep manual control after a later handoff resolves",async()=>{
  const {agent,t,owner,events}=fixture();
  agent.lifecycle({...owner,kind:"toolFinished",tool:{id:owner.toolCallId}});
  const current={...owner,toolCallId:"next"};
  const entry=agent.handoff({runtimeCancellation:current});
  agent.lifecycle({...current,kind:"clarificationRequested",i18nKey:"browserHandoff",clarificationId:"new"});
  await agent.releaseManual(t);
  assert.equal(events.length,1);
  assert.equal(events[0].args.selectedOption,"continue_agent");
  assert.ok(agent.resolveHandoff({...current,...entry.needsUserAction,decision:"continue_agent"}).ok);
  assert.equal(t.manual,false);
});
