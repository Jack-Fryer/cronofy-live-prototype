#!/usr/bin/env node
// Stands in for the claude command. It connects to the app's tools the way Claude does, following simple rules.
const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
(async () => {
  if (process.argv[2] === "auth") return console.log(JSON.stringify({ loggedIn: true }));
  let prompt = ""; for await (const c of process.stdin) prompt += c;
  const said = prompt.split("The user now says:\n").at(-1);
  const done = (result, is_error = false) => console.log(JSON.stringify({ is_error, result }));
  if (said === "signed out") return done("Failed to authenticate: OAuth session expired. Run `claude auth login`", true);
  if (arg("--tools") !== "" || !process.argv.includes("--strict-mcp-config")) return done("Claude was given more than the scheduling tools", true);
  const { url } = JSON.parse(arg("--mcp-config")).mcpServers.scheduling;
  const send = async (body) => { const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", ...body }) }); return r.status === 202 ? null : r.json(); };
  await send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  await send({ method: "notifications/initialized" });
  const { tools } = (await send({ id: 2, method: "tools/list" })).result;
  const use = async (name, args = {}) => { if (!tools.some((t) => t.name === name)) throw new Error(name); const { result } = await send({ id: 3, method: "tools/call", params: { name, arguments: args } }); return result.isError ? result.content[0].text : JSON.parse(result.content[0].text); };
  if (said === "slow") await new Promise((r) => setTimeout(r, 400));
  if (said.startsWith("book")) { const { suggested_times } = await use("suggest_times_to_meet"); return done(JSON.stringify(await use("choose_suggested_time", { time: suggested_times[0].utc }))); }
  if (said.startsWith("move")) { await use("start_rescheduling"); await use("suggest_times_to_meet"); return done(JSON.stringify(await use("choose_suggested_time", { time: "2027-01-04T09:30:00Z" }))); }
  if (said === "again") return done(JSON.stringify(await use("create_request", { minutes: 60 })));
  done(`${url} ${prompt}`);
})();
