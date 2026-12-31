// Lets an AI agent (or you) work on meetings through Cronofy's MCP Server.
//   node agent.js list
//   node agent.js times <person>
//   node agent.js book <person> <time in UTC, from "times">
//   node agent.js reopen <person>
const [command, id, time] = process.argv.slice(2);
const base = `http://localhost:${process.env.PORT || 4600}`;
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

async function post(action, body = {}) {
  const res = await fetch(`${base}/api/people/${encodeURIComponent(id)}/${action}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error);
  return json;
}

async function main() {
  if (command === "list") {
    const { connected, people } = await (await fetch(`${base}/api/state`)).json();
    return { connected, people: people.filter((p) => p.module !== "oneToOne").map(({ id, module, name, meeting }) => ({ id, module, name, meeting })) };
  }
  if (command === "times" && id) {
    const { suggested_times, all_times, time_zone, scheduling_link, text } = await post("agentTimes", { timeZone });
    return { time_zone, scheduling_link, suggested_times, all_times: all_times?.slice(0, 40), text };
  }
  if (command === "book" && id && time) return post("agentBook", { timeZone, time });
  if (command === "reopen" && id) return post("reopen");
  throw new Error("Usage: node agent.js list | times <person> | book <person> <time> | reopen <person>");
}

main().then(
  (out) => console.log(JSON.stringify(out, null, 2)),
  (e) => {
    console.error(e.cause?.code === "ECONNREFUSED" ? "The prototype isn't running. Start it with: node server.js" : e.message);
    process.exit(1);
  }
);
