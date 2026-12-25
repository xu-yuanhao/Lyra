"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path"),
  http = require("node:http");
const { setTimeout: wait } = require("node:timers/promises");
for (const scenario of ["allow","deny","clarify","parallel","cancel","background","restart"])
  test(
    "foreground Agent returns its result to the parent after " + scenario,
    { timeout: 90000 },
    async (t) => {
      const home = await fs.mkdtemp(
        path.join(os.tmpdir(), "lyra-memory-turns-"),
      );
      // Outside the project but inside a disposable home so the real permission gate is required.
      const parallel=["parallel","cancel"].includes(scenario),background=["background","restart"].includes(scenario),clarify=scenario==="clarify"||parallel||background;let resumed=false;
      let received = false;
      t.after(async () => {
        await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
      });
      let round = 0;
      const server = http.createServer(async (req, res) => {
        let body = "";
        for await (const chunk of req) body += chunk;
        if (req.url.endsWith("/models")) {
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ data: [{ id: "isolated-test" }] }));
        }
        const prompt = JSON.parse(body);
        if (!prompt.stream) {
          res.setHeader("Content-Type", "application/json");
          return res.end(
            JSON.stringify({
              choices: [
                {
                  message: { role: "assistant", content: "OK" },
                  finish_reason: "stop",
                },
              ],
            }),
          );
        }
        res.setHeader("Content-Type", "text/event-stream");
        round++;
        const child=prompt.messages.some(m=>m.role==="user"&&JSON.stringify(m.content).includes("worker-probe"));
        const returned=prompt.messages.some(m=>m.role==="tool");
        let calls=[];
        if(round===1){
          calls=Array.from({length:parallel?2:1},(_,index)=>({index,id:"call_"+index,type:"function",function:{name:"Agent",arguments:JSON.stringify({description:"probe"+index,prompt:"worker-probe "+index,subagent_type:"generalPurpose",run_in_background:background})}}));
        }else if(child&&!returned&&!resumed){
          calls=[{index:0,id:"request_"+round,type:"function",function:{name:clarify?"lyra_clarification_ask":"write_file",arguments:JSON.stringify(clarify?{question:"Continue?",allowCustomAnswer:true}:{path:path.join(home,"fixture.txt"),content:"ok",overwrite:true})}}];
        }
        const first=calls.length>0;
        const delta1=first?{role:"assistant",content:"checking",tool_calls:calls}:{role:"assistant",content:child?"child-ok":"parent-ok"};
        if(!child&&prompt.messages.some(m=>m.role==="tool"&&JSON.stringify(m.content).includes("child-ok")))received=true;
        for (const [delta, finish_reason] of [
          [delta1, null],
          [{}, first ? "tool_calls" : "stop"],
        ])
          res.write(
            "data: " +
              JSON.stringify({
                id: "local",
                object: "chat.completion.chunk",
                model: "isolated-test",
                choices: [{ index: 0, delta, finish_reason }],
              }) +
              "\n\n",
          );
        res.end("data: [DONE]\n\n");
      });
      await new Promise((r) => server.listen(0, "127.0.0.1", r));
      t.after(() => {
        server.closeAllConnections();
        server.close();
      });
      const { providers } = require("./providers.cjs"),
        { connect } = require("./runtime.cjs");
      const conf = providers(home);let
        rt = await connect(home, () => {}, conf.host);
      t.after(() => rt.close());
      await conf.save(
        rt.call,
        {
          id: "local_openai_compatible",
          create: true,
          url: "http://127.0.0.1:" + server.address().port + "/v1",
          model: "isolated-test",
          secret: "",
        },
        new AbortController().signal,
      );
      const c = (m, p) => rt.call("agent." + m, p);

      const { mode } = await c("permissionPolicy.inspect");
      if (mode !== "approval")
        await c("permissionPolicy.restrictToApproval", { expectedMode: mode });
      const workingDir = path.join(home, "project");
      await fs.mkdir(workingDir);
      const session = await c("session.create", { workingDir });
      const sent = await c("turn.send", {
        sessionId: session.id,
        text: "test child",
      });
      let approved=0,ids=[],done=false;
      for(let i=0;i<180;i++){
        await wait(90);
        const parent=await c("session.read",{sessionId:session.id});
        ids=(parent.subagents||[]).map(a=>a.id);
        const {gates}=await c("userGate.list",{sessionId:session.id});
        if(gates.length && !resumed && (!parallel || gates.length+approved===2)){
          const g=gates[0];
          if(scenario==="cancel"){
            await c("turn.cancel",{sessionId:session.id,turnId:sent.turnId});
            await wait(600);
            for(const id of ids)assert.notEqual((await c("session.read",{sessionId:id})).turnStatus,"running");
            assert.equal((await c("userGate.list",{sessionId:session.id})).gates.length,0);return;
          }
          if(scenario==="restart"){
            await wait(300);rt.close();await wait(600);resumed=true;
            rt=await connect(home,()=>{},conf.host);continue;
          }
          assert.equal(g.kind,clarify?"clarification":"permission");
          if(!background)assert.equal(parent.activeTurnId,sent.turnId);
          await c("userGate.resolve",{sessionId:session.id,kind:g.kind,gateId:g.id,...(clarify?{answer:"yes"}:{allowed:scenario==="allow"})});approved++;
        }
        if(ids.length&&parent.turnStatus==="idle"&&parent.subagents.every(x=>x.status==="idle")&&(approved||resumed)){done=true;break}
      }
      assert.ok(done,JSON.stringify({round,approved,resumed,ids}));
      if(background){
        assert.equal((await c("userGate.list",{sessionId:session.id})).gates.length,0);
        assert.ok((await c("session.read",{sessionId:ids[0]})).messages.some(m=>m.text==="child-ok"));return;
      }
      const end = await c("session.read", { sessionId: session.id });
      assert.equal(received, true);
      assert.equal(
        require("./activity.cjs").progress(end).agents[0].status,
        "completed",
      );
      assert.equal(end.turnStatus, "idle");
      assert.equal(end.subagents.length, parallel?2:1);
      assert.equal(round, parallel?6:4);
      assert.equal(end.activeTurnId, null);
      assert.equal(end.messages.at(-1).text, "parent-ok");
      assert.equal(
        await fs.access(path.join(home, "fixture.txt")).then(
          () => true,
          () => false,
        ),
        scenario === "allow",
      );
    },
  );
