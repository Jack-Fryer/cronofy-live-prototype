// Runs the prototype against a stand-in for Cronofy, built from the documented responses.
// It proves the app's logic. It does not prove the real API behaves the same way.
const http = require("node:http"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const assert = require("node:assert"); const { spawn, execFile } = require("node:child_process");
const APP = path.join(__dirname, "../skills/live-prototype/app"), API = 4691, PORT = 4692;
const reqs = new Map(); let n = 0; const seen = [];
const slots = ["09:00", "09:30", "14:00"].map((t) => ({ start: `2027-01-04T${t}:00Z`, end: `2027-01-04T${t}:59Z` }));
const view = (r) => ({ scheduling_request_id: r.id, slot_selection: r.status, primary_select_url: `https://app.cronofy.com/rts/${r.token}`,
  event: r.start ? { start: { time: r.start, tzid: "Etc/UTC" } } : {},
  integration_operations: r.status === "complete" ? { cancel_and_reschedule_url: `http://localhost:${API}/op/${r.id}/reopen` } : { simple_available_slots_url: `http://localhost:${API}/op/${r.id}/slots` } });
const mock = http.createServer(async (q, s) => {
  let raw = ""; for await (const c of q) raw += c; const b = raw ? JSON.parse(raw) : {};
  const out = (code, o) => { s.writeHead(code, { "Content-Type": "application/json" }); s.end(JSON.stringify(o)); };
  const auth = q.headers.authorization; seen.push([q.method, q.url, auth, b]);
  if (q.url === "/v1/meeting_agents") return auth === "Bearer secret" ? out(200, { meeting_agent: { state: "created", resources: [{ category: "cronofy", type: "dashboard", url: "https://app.cronofy.com/x" }] } }) : out(401, {});
  if (auth !== "Bearer good") return out(401, { error: "no" });
  if (q.url === "/v1/organizational_unit_members") return out(200, { organizational_unit_members: [{ sub: "acc_m", email: "marty@hillvalleyfutures.com" }, { sub: "acc_d", email: "doc@hillvalleyfutures.com" }] });
  if (q.url === "/v1/scheduling_requests") { const id = `srq_${++n}`; const r = { id, status: "pending", token: `t${n}` }; reqs.set(id, r); return out(200, { scheduling_request: view(r) }); }
  if (q.url === "/v1/scheduling_requests/cancel") { reqs.get(b.scheduling_request_id).status = "cancelled"; s.writeHead(202); return s.end(); }
  if (q.url === "/v1/scheduling_requests/query") return out(200, { scheduling_requests: b.scheduling_request_ids.map((i) => ({ scheduling_request: view(reqs.get(i)) })) });
  const op = q.url.match(/^\/op\/(\w+)\/(\w+)$/);
  const book = (r, start) => setTimeout(() => { r.status = "complete"; r.start = start; }, 30);
  if (op) { const r = reqs.get(op[1]);
    if (op[2] === "slots") return out(200, { integration_operation_result: { result: "success", integration_operations: { simple_select_slot_url: `http://localhost:${API}/op/${r.id}/select` }, available_slots: slots, suggested_slots: slots.slice(0, 2) } });
    if (op[2] === "select") { if (b.start.includes("14:00")) return out(409, { integration_operation_result: { result: "not_possible", result_detail: "slot_unavailable" } }); book(r, b.start); return out(202, { integration_operation_result: { result: "accepted" } }); }
    r.status = "pending_rescheduling"; r.start = null; r.token += "b"; return out(200, { integration_operation_result: { result: "success" } }); }
  if (q.url === "/v1/mcp_server") { const a = b.params.arguments; const r = [...reqs.values()].find((x) => a.scheduling_link?.endsWith(`/${x.token}`) || a.scheduling_token_id === x.token);
    if (!r) return out(200, { jsonrpc: "2.0", id: b.id, result: { isError: true, content: [{ type: "text", text: "not found" }] } });
    let c; if (b.params.name === "suggest_times_to_meet") c = { scheduling_link: a.scheduling_link, scheduling_token_id: r.token, time_zone: a.time_zone, suggested_times: slots.map((x) => ({ utc: x.start, local: x.start })) }; else { book(r, a.chosen_suggested_time); c = { selected_time: a.chosen_suggested_time }; }
    return out(200, { jsonrpc: "2.0", id: b.id, result: { structuredContent: c, content: [{ type: "text", text: JSON.stringify(c) }] } }); }
  out(404, {});
});
const base = `http://localhost:${PORT}`;
const call = async (p, body, headers = {}) => { const r = await fetch(base + p, body ? { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) } : { headers }); return { status: r.status, body: await r.json().catch(() => null) }; };
const cli = (...a) => new Promise((ok) => execFile("node", [path.join(APP, "agent.js"), ...a], { env: { ...process.env, PORT } }, (e, o, err) => ok({ code: e ? e.code : 0, o, err })));
(async () => {
  await new Promise((r) => mock.listen(API, r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "proto-"));
  const app = spawn("node", [path.join(APP, "server.js")], { env: { ...process.env, NODE_ENV: "test", TEST_API_BASE: `http://localhost:${API}`, TEST_DIR: dir, TEST_CLAUDE: path.join(__dirname, "fake-claude.js"), PORT }, stdio: ["ignore", "pipe", "inherit"] });
  let passed = 0; const t = async (name, f) => { await f(); passed++; console.log("ok  ", name); };
  const who = async (id) => (await call("/api/state")).body.people.find((c) => c.id === id);
  try {
    await new Promise((r) => app.stdout.once("data", r));
    if (process.argv[2] === "--fresh") { console.log(`${base} running, unconnected. The stand-in's token is: good`); return; }
    await t("starts unconnected", async () => assert.equal((await call("/api/state")).body.connected, false));
    await t("rejects a bad token without saving it", async () => { const r = await call("/api/setup", { region: "uk", accessToken: "bad", email: "me@example.com" }); assert.equal(r.status, 401); assert(!fs.existsSync(path.join(dir, ".env"))); });
    await t("connects, saves a private file, picks Doc as host", async () => { const r = await call("/api/setup", { region: "uk", accessToken: "good", email: "me@example.com" }); assert.equal(r.status, 200); assert.equal(fs.statSync(path.join(dir, ".env")).mode & 0o777, 0o600); assert.match((await call("/api/state")).body.host, /^doc@/); });
    await t("never returns the token to the page", async () => assert(!JSON.stringify((await call("/api/state")).body).includes('"good"')));
    await t("refuses requests from other sites and hosts", async () => { assert.equal((await call("/api/setup", {}, { Origin: "https://evil.example" })).status, 403);
      const code = await new Promise((ok) => http.get({ port: PORT, host: "127.0.0.1", path: "/api/state", headers: { Host: "evil.example" } }, (r) => { r.resume(); ok(r.statusCode); })); assert.equal(code, 403); });
    await t("doesn't serve .env or source files", async () => { for (const p of ["/.env", "/server.js", "/data.json", "/public/../.env"]) assert.equal((await call(p)).status, 404); });
    await t("creates a request and lists times", async () => { await call("/api/people/priya/start", {}); const r = await call("/api/people/priya/slots", {}); assert.equal(r.body.all.length, 3); });
    await t("explains a time that's gone", async () => { const r = await call("/api/people/priya/book", { start: slots[2].start }); assert.equal(r.status, 409); assert.match(r.body.error, /slot_unavailable/); });
    await t("books and waits for confirmation", async () => { const r = await call("/api/people/priya/book", { start: slots[0].start }); assert.equal(r.body.status, "complete"); assert.equal(r.body.start, slots[0].start); });
    await t("moves a booked interview on the same request", async () => { await call("/api/people/priya/reopen", {}); await call("/api/people/priya/slots", {}); const r = await call("/api/people/priya/book", { start: slots[1].start }); assert.equal(r.body.start, slots[1].start); assert.equal(n, 1); });
    await t("agent books through the MCP Server", async () => { const a = await cli("times", "tom"); assert.equal(a.code, 0, a.err); const b = await cli("book", "tom", slots[0].start); assert.equal(b.code, 0, b.err); assert.equal((await who("tom")).meeting.start, slots[0].start); assert(seen.some((s) => s[1] === "/v1/mcp_server" && s[3].params.name === "choose_suggested_time")); });
    await t("agent moves a booking", async () => { await cli("reopen", "tom"); await cli("times", "tom"); const b = await cli("book", "tom", slots[1].start); assert.equal(b.code, 0, b.err); assert.equal((await who("tom")).meeting.start, slots[1].start); });
    await t("agent can't book without asking for times", async () => { await call("/api/people/lena/start", {}); assert.equal((await cli("book", "lena", slots[0].start)).code, 1); });
    await t("notetaker needs the client secret, then uses it", async () => { assert.equal((await call("/api/people/priya/notetaker", { joinUrl: "https://meet.google.com/a" })).status, 400);
      await call("/api/setup", { clientSecret: "wrong" }); assert.match((await call("/api/people/priya/notetaker", { joinUrl: "https://meet.google.com/a" })).body.error, /client secret/);
      await call("/api/setup", { clientSecret: "secret" }); const r = await call("/api/people/priya/notetaker", { joinUrl: "https://meet.google.com/a" }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert(r.body.dashboard); });
    await t("shows an uploaded transcript, and can remove it", async () => {
      const file = JSON.parse(fs.readFileSync(path.join(__dirname, "transcripts.json"))).hiring; file.summary = "x".repeat(50000);
      assert.equal((await call("/api/people/lena/transcript", { file })).status, 200); const mine = (await who("lena")).transcript; assert.equal(mine.paragraphs[0].speaker, "Interviewer"); assert.match(mine.paragraphs[0].text, /proud of/);
      for (const bad of [{}, { file: { a: 1 } }, { file: null }, { file: { paragraphs: [] } }]) assert.equal((await call("/api/people/tom/transcript", bad)).status, 422);
      await call("/api/people/lena/removeTranscript", {}); assert.equal((await who("lena")).transcript, null); });
    await t("books a review and a return-to-work meeting with their own names and lengths", async () => {
      await call("/api/people/maya/start", {}); await call("/api/people/sam/start", {});
      const made = seen.filter((x) => x[1] === "/v1/scheduling_requests").map((x) => [x[3].event.summary, x[3].event.duration.minutes]);
      assert.deepEqual(made.slice(-2), [["Mid-year review: Maya Lindqvist", 60], ["Return-to-work meeting: Sam Whitlock", 30]]); });
    await t("approving sample leave never calls Cronofy", async () => { const before = seen.length; await call("/api/leave", { approved: true }); assert.equal((await call("/api/state")).body.leaveApproved, true); assert.equal(seen.length, before); });
    await t("Embed keys are checked, kept private and survive a settings change", async () => {
      assert.equal((await call("/api/embed-keys", { key: "ESK_x", secret: "EMB_x" })).status, 422);
      assert.equal((await call("/api/embed/lena")).body.token, null);
      assert.equal((await call("/api/embed-keys", { key: "EMB_pub", secret: "ESK_private" })).status, 200);
      await call("/api/setup", { email: "me@example.com" });
      const r = await call("/api/embed/lena"); assert(!JSON.stringify(r.body).includes("ESK_private"));
      const [head, claims, sig] = r.body.token.split("."); const c = JSON.parse(Buffer.from(claims, "base64url"));
      assert.equal(c.iss, "EMB_pub"); assert.equal(c.aud, "scheduler_embed"); assert(c.exp - c.iat <= 4 * 60 * 60, "Cronofy rejects tokens that last over four hours"); assert.equal(c.organizational_unit_id, "hill_valley_futures_sandbox");
      assert.equal(sig, require("node:crypto").createHmac("sha256", "ESK_private").update(`${head}.${claims}`).digest("base64url")); });
    await t("a request made in Embed is saved to the candidate, then booked by the agent", async () => {
      reqs.set("srq_embed", { id: "srq_embed", status: "pending", token: "embedtoken" });
      assert.equal((await call("/api/people/lena/embedCreated", { requestId: "nope" })).status, 422);
      assert.equal((await call("/api/people/lena/embedCreated", { requestId: "srq_embed" })).status, 200);
      assert.equal((await who("lena")).meeting.viaEmbed, true);
      await cli("times", "lena"); const b = await cli("book", "lena", slots[0].start); assert.equal(b.code, 0, b.err);
      const l = await who("lena"); assert.equal(l.meeting.status, "complete"); assert.equal(l.meeting.viaEmbed, true); });
    await t("only the Embed page can load Cronofy's screens", async () => {
      const csp = async (p) => (await fetch(base + p)).headers.get("content-security-policy");
      assert.match(await csp("/embed/lena"), /connect-src 'self' https:\/\/\*\.cronofy\.com; frame-src https:\/\/\*\.cronofy\.com/); assert.doesNotMatch(await csp("/"), /cronofy/); });
    await t("refreshing the demo clears the work but keeps the connection", async () => {
      await call("/api/leave", { approved: true });
      assert.equal((await call("/api/reset", {})).status, 200);
      const s = (await call("/api/state")).body;
      assert(s.people.every((p) => !p.meeting && (p.module === "oneToOne" ? p.transcript.sample : !p.transcript))); assert.equal(s.activity.length, 0);
      assert.equal(s.leaveApproved, false); assert.equal(s.connected, true);
      assert((await call("/api/embed/lena")).body.token, "Embed keys are kept");
      assert.equal((await call("/api/people/lena/start", {})).status, 200); });
    await t("creates a sample transcript and scorecard, and a real one replaces them", async () => {
      assert.equal((await call("/api/people/tom/populateScorecard", {})).status, 409);
      assert.equal((await call("/api/people/maya/populateScorecard", {})).status, 404);
      assert.equal((await call("/api/people/tom/sampleTranscript", {})).status, 200);
      let p = await who("tom"); assert.equal(p.transcript.sample, true); assert(p.transcript.paragraphs.some((x) => x.speaker === p.name));
      assert.equal((await call("/api/people/tom/populateScorecard", {})).status, 200);
      const n = (await who("tom")).scorecard.rows.length;
      assert.equal((await call("/api/people/tom/saveScorecard", { scores: Array(n).fill(9) })).status, 422);
      assert.equal((await call("/api/people/tom/saveScorecard", { scores: Array(n).fill(3) })).status, 200);
      p = await who("tom"); assert(p.scorecard.saved && p.scorecard.rows.every((r) => r.score === 3));
      await call("/api/people/tom/transcript", { file: JSON.parse(fs.readFileSync(path.join(__dirname, "transcripts.json"))).hiring });
      p = await who("tom"); assert(!p.transcript.sample); assert.equal(p.scorecard, null); });
    await t("the sample interview is complete, timed and quoted accurately", async () => {
      const s = JSON.parse(fs.readFileSync(path.join(APP, "samples/hiring.json")));
      for (const r of s.scorecard) assert(s.paragraphs.some((x) => x.speaker === "Candidate" && x.text.includes(r.evidence)), r.evidence);
      assert(s.paragraphs.length > 100 && s.paragraphs.every((x, n, all) => !n || x.start > all[n - 1].start));
      await call("/api/people/priya/sampleTranscript", {});
      const shown = JSON.stringify((await who("priya")).transcript); assert(shown.includes("Hi Priya")); assert(!/\{candidate|\{interviewer|Olivia|Ridderhof/.test(shown));
      for (const id of ["maya", "nina"]) { await call(`/api/people/${id}/sampleTranscript`, {}); const w = await who(id);
        assert(w.transcript.paragraphs.length > 20 && w.transcript.summary.startsWith(w.name.split(" ")[0])); assert(!JSON.stringify(w.transcript).includes("{candidate")); } });
    await t("the form's choices reach Cronofy, and bad ones are refused", async () => {
      await call("/api/reset", {});
      const good = { title: "Panel interview", minutes: 45, days: 28, interviewers: ["doc", "marty"], timeZone: "Asia/Singapore" };
      for (const wrong of [{ title: " " }, { minutes: 5 }, { days: 36 }, { interviewers: [] }, { interviewers: ["biff"] }, { timeZone: "Mars/Base" }]) {
        assert.equal((await call("/api/people/lena/start", { ...good, ...wrong })).status, 422); }
      assert.equal((await call("/api/people/lena/start", good)).status, 200);
      const sent = seen.filter((x) => x[1] === "/v1/scheduling_requests").at(-1)[3];
      assert.deepEqual(sent.event, { summary: "Panel interview", duration: { minutes: 45 } });
      assert.equal(sent.host.sub, "acc_d"); assert.deepEqual(sent.collaborator_groups[0].members, [{ sub: "acc_m" }]); assert.equal(sent.availability_mode.scheduling_period, 28);
      assert.equal((await who("lena")).meeting.details.timeZone, "Asia/Singapore"); });
    await t("changing the details cancels the old request and brings the form back", async () => {
      assert.equal((await call("/api/people/lena/changeDetails", {})).status, 200); assert.equal((await who("lena")).meeting, null);
      assert.equal([...reqs.values()].at(-1).status, "cancelled"); });
    await t("the assistant books and moves a meeting through the MCP Server", async () => {
      await call("/api/reset", {});
      const ask = (id, message) => call(`/api/assistant/${id}`, { message, timeZone: "Europe/London" });
      assert.deepEqual((await ask("tom", "book it")).body, {}); let tom = await who("tom");
      assert.equal(tom.meeting.start, "2027-01-04T09:00:00Z"); assert.equal(tom.assistant.messages.length, 2);
      assert.deepEqual(tom.assistant.messages[1].used, ["Cronofy MCP Server: suggest_times_to_meet", "Cronofy MCP Server: choose_suggested_time"]);
      assert.match((await ask("tom", "again")).body.error || (await who("tom")).assistant.messages.at(-1).text, /already a request/);
      await ask("tom", "move it"); tom = await who("tom"); assert.equal(tom.meeting.start, "2027-01-04T09:30:00Z"); assert.equal((await who("lena")).meeting, null); });
    await t("the assistant asks for a sign-in, and its tools close after each answer", async () => {
      const ask = (id, message) => call(`/api/assistant/${id}`, { message, timeZone: "Europe/London" });
      assert.deepEqual((await call("/api/assistant")).body, { ready: true }); assert.deepEqual((await ask("lena", "signed out")).body, { needs: "signin" }); assert.equal((await who("lena")).assistant.messages.length, 0);
      await ask("lena", "hello"); const [url, ...rest] = (await who("lena")).assistant.messages[1].text.split(" "); assert(!rest.join(" ").includes("good"));
      assert.equal((await call(new URL(url).pathname, { jsonrpc: "2.0", id: 9, method: "tools/list" })).status, 404);
      const slow = ask("lena", "slow"); await new Promise((r) => setTimeout(r, 150)); assert.match((await ask("tom", "hello")).body.error, /still working/); await call("/api/reset", {}); await slow;
      assert.equal((await who("lena")).assistant.messages.length, 0); assert.equal((await ask("lena", " ")).status, 422); assert.equal((await ask("nobody", "hi")).status, 404); });
    await t("shows only hiring when that's the only module", async () => {
      const file = path.join(APP, "config.json"), before = fs.readFileSync(file, "utf8");
      fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(before), modules: ["hiring"] }));
      let people, maya;
      try { ({ people } = (await call("/api/state")).body); maya = await call("/api/people/maya/start", {}); } finally { fs.writeFileSync(file, before); }
      assert.deepEqual(people.map((p) => p.id), ["priya", "tom", "lena"]); assert.equal(maya.status, 404); });
    await t("rejects unknown people and actions", async () => { assert.equal((await call("/api/people/nobody/start", {})).status, 404); assert.equal((await call("/api/people/priya/constructor", {})).status, 404); });
    await t("one-to-ones are already linked, can move both ways, and keep an agenda", async () => {
      await call("/api/reset", {}); const id = "maya-one-to-one", agenda = (body) => call(`/api/people/${id}/agenda`, body), move = (body) => call(`/api/people/${id}/moveOneToOne`, body), before = seen.length;
      const { next } = await who(id); assert(new Date(next.start) > new Date() && next.past.every((d) => new Date(d) < new Date())); assert(next.offers.length >= 3 && !next.offers.includes(next.start));
      assert.equal((await call(`/api/people/${id}/start`, {})).status, 409); assert.equal((await call(`/api/people/${id}/agentTimes`, {})).status, 409);
      await move({ start: next.offers[0], movedIn: "app" }); let now = (await who(id)).next; assert.deepEqual([now.start, now.movedIn], [next.offers[0], "app"]); assert(now.offers.includes(next.start));
      await move({ movedIn: "calendar" }); now = (await who(id)).next; assert.equal(now.movedIn, "calendar"); assert.notEqual(now.start, next.offers[0]);
      for (const wrong of [{}, { start: "2020-01-01T00:00:00.000Z", movedIn: "app" }, { start: next.offers[1] }]) assert.equal((await move(wrong)).status, 422);
      assert.equal((await call("/api/people/maya/moveOneToOne", { movedIn: "calendar" })).status, 404); assert.equal(seen.length, before);
      assert.equal((await who(id)).agenda.length, 2); await agenda({ add: " Budget " }); await agenda({ toggle: 0 }); await agenda({ remove: 1 });
      assert.deepEqual((await who(id)).agenda.map((a) => [a.text, a.done]), [["Team schedule: first ideas", true], ["Budget", false]]);
      for (const wrong of [{}, { add: " " }, { add: 5 }, { toggle: 9 }, { remove: "0" }]) assert.equal((await agenda(wrong)).status, 422);
      assert.equal((await call("/api/people/maya/agenda", { add: "x" })).status, 404);
      const { transcript: s } = await who(id); assert(!/\{(candidate|interviewer)/.test(JSON.stringify(s)));
      for (const x of s.suggested) assert(s.paragraphs.some((q) => q.start === x.start), x.text);
      assert(s.paragraphs.every((q, n, all) => !n || q.start > all[n - 1].start));
      await call("/api/reset", {}); assert.equal((await who(id)).agenda.length, 2); });
    await t("nobody's one-to-one lands on their own leave", async () => {
      const { config, people } = (await call("/api/state")).body, day = new Date(); day.setHours(12, 0, 0, 0);
      day.setDate(day.getDate() - ((day.getDay() + 6) % 7) + (day.getDay() % 6 === 0 ? 7 : 0));
      const off = (l) => Array.from({ length: l.to - l.from + 1 }, (_, i) => { const d = new Date(day); d.setDate(day.getDate() + l.week * 7 + l.from + i); return d.toDateString(); });
      for (const l of [config.leaveRequest, ...config.leaveBooked]) { const { next } = people.find((p) => p.reviewId === l.person);
        assert(next.offers.length >= 3, l.person); for (const x of [next.start, ...next.offers]) assert(!off(l).includes(new Date(x).toDateString()), `${l.person} ${x}`); } });
    await t("the setup screenshots load", async () => {
      for (const n of ["create-application", "create-sandbox", "access-token", "meeting-agents"]) {
        const [status, type, size] = await new Promise((done, fail) => require("node:http").get(`${base}/guide/${n}.png`, (r) => { let size = 0; r.on("data", (d) => size += d.length).on("end", () => done([r.statusCode, r.headers["content-type"], size])); }).on("error", fail));
        assert(status === 200 && type.startsWith("image/png") && size > 10000, n); } });
    await t("every page opens, whatever stage each meeting is at", async () => {
      const { errors, drawn, expected } = await require("./pages")(path.join(APP, "public"), (await call("/api/state")).body);
      assert.deepEqual(errors, []); assert.equal(drawn, expected);
      for (const { id } of (await call("/api/state")).body.people) await call(`/api/people/${id}/sampleTranscript`, {});
      await call("/api/people/priya/populateScorecard", {});
      assert.deepEqual((await require("./pages")(path.join(APP, "public"), (await call("/api/state")).body)).errors, []); });
    console.log(`\n${passed} passed`);
    if (process.argv[2] === "--keep") { console.log(`${base} left running against the stand-in`); return; }
  } catch (e) { console.error("FAIL", e.message); process.exitCode = 1; }
  app.kill(); mock.close();
})();
