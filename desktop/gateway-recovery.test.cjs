const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  http = require("node:http");
const { providers } = require("./providers.cjs");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
test("desktop: local facts and bounded gateway diagnostic recovery", async (t) => {
  const home = await fs.mkdtemp(
    path.join(require("node:os").tmpdir(), "ly-gateway-"),
  );
  const bodies = [];
  let fail = 0;
  const diagnostic = "(The model asked for a tool this session doesn't have.)";
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const b of req) raw += b;
    res.setHeader("Content-Type", "application/json");
    if (req.url.endsWith("/models"))
      return res.end(JSON.stringify({ data: [{ id: "local-test" }] }));

    bodies.push(raw);
    if (JSON.parse(raw).stream) {
      res.setHeader("Content-Type", "text/event-stream");
      for (const [delta, reason] of [
        [{ role: "assistant", content: fail-- > 0 ? diagnostic : "OK" }, null],
        [{}, "stop"],
      ])
        res.write(
          "data: " +
            JSON.stringify({
              id: "chatcmpl-test",
              object: "chat.completion.chunk",
              created: 1,
              model: "local-test",
              choices: [{ index: 0, delta, finish_reason: reason }],
            }) +
            "\n\n",
        );
      return res.end("data: [DONE]\n\n");
    }
    res.end(
        JSON.stringify({
          choices: [
            {
              message: { role: "assistant", content: "OK" },
              finish_reason: "stop",
            },
          ],
        }),
      );
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { connect } = require("./runtime.cjs");
  const conf = providers(home);
  const host = require("./workspace-agent.cjs").bridge(() => null, null, conf.host);
  const rt = await connect(home, () => {}, host);
  t.after(() => {
    rt?.close();
    server.closeAllConnections();
    server.close();
  });

  await conf.save(
    rt.call,
    {
      id: "local_openai_compatible",
      create: true,
      url: "http://127.0.0.1:" + server.address().port + "/v1",
      model: "local-test",
      secret: "",
    },
    new AbortController().signal,
  );
  const c = (name, args) => rt.call("agent." + name, args);
  for (const errors of [1, 3, 0]) {
    const session = await c("session.create", { workingDir: home });
    const before = bodies.length;
    fail = errors;
    await c("turn.send", { sessionId: session.id, text: "What OS is this?" });
    const expected = errors ? 2 : 1;
    for (let i = 0; i < 120 && bodies.length < before + expected; i++) await wait(100);
    await wait(800);
    const requests = bodies.slice(before).map(raw => JSON.parse(raw));
    assert.equal(requests.length, expected);
    const wire = JSON.stringify(requests[0].messages);
    assert.equal(wire.split("You are Lyra, a general-purpose AI agent").length, 2);
    assert.doesNotMatch(wire, /You work at Lyra|You were hired by|Their known email addresses|runtimeTurnId=|workingDir=/);
    assert.match(wire, /Tools run on .+ in .+ \((?:non-)?Git\)\. It is/);
    if (errors) {
      assert.match(JSON.stringify(requests[1].messages), /No tool ran in that attempt/);
      assert.notEqual(requests[1].tool_choice, "required");
    }
  }
});
