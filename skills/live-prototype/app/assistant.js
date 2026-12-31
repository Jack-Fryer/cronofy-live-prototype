// The scheduling assistant. Claude does the thinking, using the person's own Claude Code sign-in.
// It gets a handful of scheduling tools for one person, and nothing else: no files, no commands, no keys.
const { execFile, spawn } = require("node:child_process");
const crypto = require("node:crypto");
const os = require("node:os");

const MODEL = "sonnet";
const TIMEOUT = 120000;

const text = (description) => ({ type: "string", description });
const none = { type: "object", properties: {} };
// `via` is shown under each reply, so people can see which part of Cronofy did the work.
const TOOLS = {
  get_booking: { doing: "Checking the booking", description: "Get the current status, time and scheduling link of this person's meeting.", inputSchema: none },
  create_request: {
    doing: "Creating the request", via: "Cronofy API: create Scheduling Request",
    description: "Create the scheduling request with specific settings. Only needed when the user asks for a length, period or interviewers other than the defaults. Fails if a request already exists.",
    inputSchema: { type: "object", properties: {
      minutes: { type: "integer", description: "Length, 15 to 480" }, days: { type: "integer", description: "How many days ahead to look, 1 to 35" },
      interviewers: { type: "array", items: { type: "string", enum: ["doc", "marty"] }, description: "Doc Brown is doc, Marty McFly is marty. The first one hosts." } } },
  },
  suggest_times_to_meet: {
    doing: "Checking calendars", via: "Cronofy MCP Server: suggest_times_to_meet",
    description: "Get the times that are free. Creates a request with the default settings if there isn't one. Call this before choose_suggested_time.", inputSchema: none,
  },
  choose_suggested_time: {
    doing: "Booking the time", via: "Cronofy MCP Server: choose_suggested_time",
    description: "Book one of the times suggest_times_to_meet returned. Sends a real invitation.",
    inputSchema: { type: "object", properties: { time: text("The start time in UTC, exactly as suggest_times_to_meet returned it") }, required: ["time"] },
  },
  start_rescheduling: {
    doing: "Releasing the old time", via: "Cronofy API: reschedule",
    description: "Release a booked time so a new one can be chosen. Always finish by booking a new time.", inputSchema: none,
  },
};

function instructions({ who, meetingName, timeZone, productName }) {
  const now = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeStyle: "short", timeZone }).format(new Date());
  return `You are the scheduling assistant inside ${productName}, an HR app. You help the person using the app schedule one meeting: the ${meetingName.toLowerCase()} with ${who.name} (${who.role}). You can't help with anyone else's meeting, or with anything other than scheduling. Say so briefly if asked.

It is ${now} in ${timeZone}. Give times in that time zone, like "Monday 4 January at 9:30".

Use your tools for every fact about availability and bookings. Never guess a time or say something is booked unless a tool confirmed it. If a tool fails, say what went wrong in plain words.

Book or move the meeting only when the user has asked for that. If they gave a clear rule, such as "the first free morning", pick the matching time and book it. If they only asked what's free, offer up to three times and ask which they'd like. Once a meeting is booked, you can only see other times by releasing the booked one. If they ask what else is free, explain that and ask before you do it.

If they want to send ${who.name.split(" ")[0]} a link, get times first so the request exists, then give them the scheduling link. You can't send messages.

Reply in one to three short, friendly sentences of plain text. No markdown, lists, emojis or em dashes. Say a meeting was moved or rescheduled. If the old time has been released and no new one is booked yet, say so. Don't mention tools, UTC or IDs.`;
}

// One conversation per person, kept in memory only.
let chats = {};
let current = null; // The one run in progress.

const view = (id) => ({ messages: chats[id] || [], doing: current?.id === id ? current.doing : null });

function reset() {
  current?.child?.kill();
  current = null;
  chats = {};
}

const COMMAND = process.env.NODE_ENV === "test" && process.env.TEST_CLAUDE ? process.env.TEST_CLAUDE : "claude";

function runClaude(run, system, prompt, port) {
  const config = { mcpServers: { scheduling: { type: "http", url: `http://127.0.0.1:${port}/assistant/${run.key}` } } };
  const args = ["-p", "--output-format", "json", "--model", MODEL, "--system-prompt", system,
    "--tools", "", "--strict-mcp-config", "--mcp-config", JSON.stringify(config), "--allowedTools", ...Object.keys(TOOLS).map((t) => `mcp__scheduling__${t}`),
    "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence"];
  return new Promise((resolve) => {
    const child = spawn(COMMAND, args, { cwd: os.tmpdir(), stdio: ["pipe", "pipe", "pipe"] });
    run.child = child;
    let out = "", err = "";
    const timer = setTimeout(() => { run.late = true; child.kill(); }, TIMEOUT);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.stdin.on("error", () => {}); // It can exit before reading.
    child.on("error", (e) => { clearTimeout(timer); resolve({ missing: e.code === "ENOENT", failed: true }); });
    child.on("close", () => {
      clearTimeout(timer);
      try {
        const result = JSON.parse(out);
        resolve({ failed: Boolean(result.is_error) || typeof result.result !== "string", text: result.result });
      } catch { resolve({ failed: true, text: err }); }
    });
    child.stdin.end(prompt);
  });
}

// Whether the claude command is here and signed in.
const status = () => new Promise((resolve) => {
  execFile(COMMAND, ["auth", "status"], { cwd: os.tmpdir(), timeout: 15000 }, (error, out) => {
    if (error?.code === "ENOENT") return resolve({ ready: false, needs: "install" });
    let ready = false;
    try { ready = JSON.parse(out).loggedIn === true; } catch { /* Treated as signed out. */ }
    resolve(ready ? { ready } : { ready, needs: "signin" });
  });
});

// `tools` does the work for each tool, so this file never touches Cronofy or its keys.
async function ask({ id, message, tools, port, ...about }) {
  if (current) return { error: "The assistant is still working on the last request." };
  const run = { id, key: crypto.randomBytes(24).toString("hex"), tools, used: [], doing: "Thinking" };
  current = run;
  const history = (chats[id] || []).slice(-12);
  const prompt = `${history.length ? `The conversation so far:\n${history.map((m) => `${m.from === "user" ? "User" : "You"}: ${m.text}`).join("\n")}\n\n` : ""}The user now says:\n${message}`;
  const result = await runClaude(run, instructions(about), prompt, port);
  if (current !== run) return {}; // The demo was refreshed.
  current = null;
  if (result.missing) return { needs: "install" };
  if (result.failed) {
    if (/authenticat|log ?in|sign ?in|api key/i.test(result.text || "")) return { needs: "signin" };
    if (!run.late) console.error("The assistant failed:", String(result.text || "").slice(0, 300));
    return { error: run.late ? "The assistant took too long. Check the page before trying again, in case the time was booked." : "The assistant couldn't answer. Try again in a moment." };
  }
  chats[id] = [...(chats[id] || []), { from: "user", text: message }, { from: "assistant", text: result.text.trim(), used: [...new Set(run.used)] }];
  return {};
}

// The small MCP server Claude connects to. The address only works while its question is being answered.
async function mcp(key, { id, method, params }) {
  if (!current || key !== current.key) return null;
  const run = current;
  const reply = (result) => ({ jsonrpc: "2.0", id, result });
  if (method === "initialize") {
    return reply({ protocolVersion: params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "scheduling", version: "1.0.0" } });
  }
  if (method === "ping") return reply({});
  if (method === "tools/list") return reply({ tools: Object.entries(TOOLS).map(([name, { description, inputSchema }]) => ({ name, description, inputSchema })) });
  if (method === "tools/call" && Object.hasOwn(TOOLS, params?.name)) {
    const tool = TOOLS[params.name];
    run.doing = tool.doing;
    try {
      const result = await run.tools[params.name](params.arguments || {});
      if (tool.via) run.used.push(tool.via);
      return reply({ content: [{ type: "text", text: JSON.stringify(result) }] });
    } catch (e) {
      return reply({ isError: true, content: [{ type: "text", text: e.message }] });
    } finally { run.doing = "Thinking"; }
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: "Not supported" } };
}

module.exports = { ask, mcp, reset, status, view };
