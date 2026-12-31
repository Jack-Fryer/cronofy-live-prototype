// The prototype's local server. Listens on this machine only. No dependencies.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { REGIONS, CronofyError, createClient } = require("./cronofy");
const assistant = require("./assistant");

const PORT = Number(process.env.PORT || 4600);
const DIR = process.env.NODE_ENV === "test" && process.env.TEST_DIR ? process.env.TEST_DIR : __dirname;
const ENV_FILE = path.join(DIR, ".env");
const DATA_FILE = path.join(DIR, "data.json");

function readConfig() {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, "config.json"), "utf8"));
  config.meetings.oneToOne ||= { name: "One-to-one", minutes: 30 };
  return config;
}

function readEnv() {
  const env = {};
  if (fs.existsSync(ENV_FILE)) {
    for (const line of fs.readFileSync(ENV_FILE, "utf8").split("\n")) {
      const at = line.indexOf("=");
      if (at > 0) env[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
  }
  return env;
}

function writeEnv(env) {
  fs.writeFileSync(ENV_FILE, Object.entries(env).map(([k, v]) => `${k}=${v}\n`).join(""), { mode: 0o600 });
  fs.chmodSync(ENV_FILE, 0o600);
}

let data = { meetings: {}, activity: [] };
if (fs.existsSync(DATA_FILE)) data = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
const save = () => fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));

function log(entry) {
  // Repeated status checks would bury the calls worth seeing.
  const [last] = data.activity;
  if (last?.label === entry.label && last.status === entry.status) data.activity.shift();
  data.activity.unshift({ at: new Date().toISOString(), ...entry });
  data.activity = data.activity.slice(0, 60);
  save();
}

function client(env = readEnv()) {
  if (!env.CRONOFY_ACCESS_TOKEN) throw new CronofyError("Connect your sandbox first.", 400);
  return createClient({
    region: env.CRONOFY_REGION,
    accessToken: env.CRONOFY_ACCESS_TOKEN,
    clientSecret: env.CRONOFY_CLIENT_SECRET,
    log,
  });
}

// Everyone in Performance also has a weekly one-to-one. These are samples of meetings already in a calendar.
const people = (config) => config.people.filter((p) => config.modules.includes(p.module))
  .flatMap((p) => (p.module === "performance" ? [p, { ...p, id: `${p.id}-one-to-one`, module: "oneToOne", reviewId: p.id }] : [p]));

function person(id) {
  const found = people(readConfig()).find((p) => p.id === id);
  if (!found) throw new CronofyError("Nobody here has that ID.", 404);
  return found;
}

const meeting = (id) => {
  if (!data.meetings[id]) throw new CronofyError("This person has no meeting yet.", 409);
  return data.meetings[id];
};

// Copies what the app needs from Cronofy's view of the request, which is the source of truth.
function sync(id, request) {
  const event = request.event || request.events?.[0] || {};
  const previous = data.meetings[id] || {};
  data.meetings[id] = {
    ...previous,
    requestId: request.scheduling_request_id,
    viaEmbed: previous.requestId === request.scheduling_request_id && Boolean(previous.viaEmbed),
    status: request.slot_selection,
    link: request.primary_select_url,
    start: request.slot_selection === "complete" ? event.start?.time || event.start || null : null,
    slotsUrl: request.integration_operations?.simple_available_slots_url || null,
    rescheduleUrl: request.integration_operations?.cancel_and_reschedule_url || null,
  };
  save();
  return data.meetings[id];
}

async function refresh(id) {
  const { requestId } = meeting(id);
  const request = await client().getRequest(requestId);
  // The demo may have been refreshed while Cronofy was answering.
  if (meeting(id).requestId !== requestId) return meeting(id);
  if (!request) throw new CronofyError("Cronofy couldn't find that Scheduling Request.", 404);
  return sync(id, request);
}

// Changes are accepted first and processed moments later, so check until the state arrives.
async function waitFor(id, ready) {
  let current;
  for (let i = 0; i < 8; i++) {
    current = await refresh(id);
    if (ready(current)) return current;
    await new Promise((r) => setTimeout(r, process.env.NODE_ENV === "test" ? 20 : 1000));
  }
  return current;
}

const INTERVIEWERS = { doc: "Doc Brown", marty: "Marty McFly" };

// Checks what came from the form, and fills in anything the agent left out.
function requestDetails(id, options) {
  const who = person(id);
  if (who.module === "oneToOne") throw new CronofyError("One-to-ones are samples of meetings already in the calendar, so there's nothing to book.", 409);
  const type = readConfig().meetings[who.module];
  const { title = `${type.name}: ${who.name}`, minutes = type.minutes, days = 14, interviewers = ["doc"], timeZone = null } = options;
  const bad = (message) => { throw new CronofyError(message, 422); };
  if (typeof title !== "string" || !title.trim() || title.length > 200) bad("Give it a title of up to 200 characters.");
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 480) bad("Choose a duration from 15 minutes to 8 hours.");
  if (!Number.isInteger(days) || days < 1 || days > 35) bad("Choose a period of up to 35 days.");
  if (!Array.isArray(interviewers) || !interviewers.length || !interviewers.every((k) => Object.hasOwn(INTERVIEWERS, k))) bad("Choose who's in the meeting.");
  if (timeZone) try { new Intl.DateTimeFormat("en", { timeZone }); } catch { bad("That time zone isn't recognized."); }
  return { title: title.trim(), minutes, days, interviewers, timeZone };
}

async function start(id, options = {}) {
  if (data.meetings[id] && !["cancelled", "expired"].includes(data.meetings[id].status)) return refresh(id);
  const env = readEnv();
  const details = requestDetails(id, options);
  let subs = [env.HOST_SUB];
  if (details.interviewers.join() !== "doc") {
    const members = await client().members();
    subs = details.interviewers.map((key) => members.find((m) => m.email?.startsWith(`${key}@`))?.sub);
    if (subs.includes(undefined)) throw new CronofyError("Your sandbox doesn't have that interviewer.", 422);
  }
  const [host, ...others] = subs;
  const request = await client().createRequest({
    host: { sub: host },
    // Everyone in this group has to be free too.
    ...(others.length && { collaborator_groups: [{ name: "Interviewers", members: others.map((sub) => ({ sub })), required: "all" }] }),
    // The people are fictional, so invitations go to the person running the prototype.
    recipients: [{ email: env.YOUR_EMAIL, display_name: person(id).name, slot_selector: true }],
    event: { summary: details.title, duration: { minutes: details.minutes } },
    availability_mode: { mode: "working_hours", scheduling_period: details.days },
  });
  Object.assign(sync(id, request), { details, viaEmbed: false });
  save();
  return data.meetings[id];
}

// Signs a short-lived token for Cronofy Embed. The secret never leaves this server.
function embedToken({ EMBED_KEY, EMBED_SECRET }) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({
    iss: EMBED_KEY, iat: now - 5, exp: now + 60 * 60, aud: "scheduler_embed", jti: crypto.randomUUID(),
    organizational_unit_id: "hill_valley_futures_sandbox",
  })}`;
  return `${unsigned}.${crypto.createHmac("sha256", EMBED_SECRET).update(unsigned).digest("base64url")}`;
}

function embedView(id) {
  person(id);
  const env = readEnv();
  return { token: env.EMBED_KEY && env.EMBED_SECRET ? embedToken(env) : null };
}

function saveEmbedKeys({ key, secret }) {
  const next = { EMBED_KEY: String(key || "").trim(), EMBED_SECRET: String(secret || "").trim() };
  if (!/^EMB_\S+$/.test(next.EMBED_KEY)) throw new CronofyError("The public key should start with EMB_.", 422);
  if (!/^ESK_\S+$/.test(next.EMBED_SECRET)) throw new CronofyError("The Embed secret should start with ESK_.", 422);
  writeEnv({ ...readEnv(), ...next });
  return { ok: true };
}

// One sample conversation per module, told with each person's own name. Nothing in them comes from a real call.
const samples = Object.fromEntries(["hiring", "performance", "oneToOne", "absence"].map((m) =>
  [m, JSON.parse(fs.readFileSync(path.join(__dirname, "samples", `${m}.json`), "utf8"))]));
function sampleTranscript(who) {
  const { scorecard, agenda, ...rest } = samples[who.module];
  const first = (name) => name.split(" ")[0];
  const fill = (text) => text.replaceAll("{candidate}", first(who.name)).replaceAll("{interviewer}", first(rest.interviewer));
  return { ...rest, sample: true, summary: fill(rest.summary),
    paragraphs: rest.paragraphs.map((p) => ({ start: p.start, speaker: p.speaker === "Candidate" ? who.name : rest.interviewer, text: fill(p.text) })) };
}

// Whether a time falls in someone's sample leave. Week 0 starts on the Monday the team calendar starts on.
function onLeave(who, time) {
  const { leaveRequest, leaveBooked = [] } = readConfig();
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) + (monday.getDay() % 6 ? 0 : 7));
  const day = Math.floor((new Date(time).setHours(12, 0, 0, 0) - monday) / 864e5);
  return [leaveRequest, ...leaveBooked].some((l) => l?.person === who.reviewId && day >= l.week * 7 + l.from && day <= l.week * 7 + l.to);
}

// The next weekly slot, the two before it, and a few times it could move to.
function oneToOne(who) {
  const { day = 4, time = "10:00" } = who.oneToOne || {};
  const at = (base, days, clock) => {
    const d = new Date(base);
    d.setDate(d.getDate() + days);
    d.setHours(...clock.split(":").map(Number), 0, 0);
    return d;
  };
  let usual = at(Date.now(), (day - new Date().getDay() + 7) % 7, time);
  if (usual < Date.now()) usual = at(usual, 7, time);
  const moved = data.oneToOnes?.[who.id];
  const current = moved && new Date(moved.start) > Date.now() && !onLeave(who, moved.start) ? moved : { start: usual.toISOString(), movedIn: null };
  const offers = [[0, time], [0, "16:00"], [1, "11:00"], [1, "15:30"], [2, "09:30"], [6, "10:30"], [7, "11:30"]].map(([n, clock]) => at(usual, n, clock))
    .filter((d) => d.getDay() % 6 && !onLeave(who, d) && d.toISOString() !== current.start).map((d) => d.toISOString());
  return { ...current, minutes: readConfig().meetings.oneToOne.minutes, usual: usual.toISOString(), past: [at(usual, -7, time).toISOString(), at(usual, -14, time).toISOString()], offers };
}

const agendaFor = (who) => data.agendas?.[who.id] || samples.oneToOne.agenda.map(({ by, text }) => ({ by: by === "Candidate" ? "them" : "you", text, done: false }));

const actions = {
  // Moves the sample one-to-one, either from the app or as if someone had moved it in their calendar.
  async moveOneToOne(id, { start: time, movedIn }) {
    const who = person(id);
    if (who.module !== "oneToOne") throw new CronofyError("That meeting isn't a one-to-one.", 404);
    const { offers } = oneToOne(who);
    const chosen = movedIn === "calendar" ? offers.find((o) => o !== oneToOne(who).usual) : time;
    if (!["app", "calendar"].includes(movedIn) || !offers.includes(chosen)) throw new CronofyError("Choose one of the times shown.", 422);
    data.oneToOnes = { ...data.oneToOnes, [id]: { start: chosen, movedIn } };
    save();
    return { ok: true };
  },
  // One change at a time: add a talking point, tick it off or remove it.
  async agenda(id, { add, toggle, remove }) {
    const who = person(id);
    if (who.module !== "oneToOne") throw new CronofyError("Agendas are only for one-to-ones.", 404);
    let items = agendaFor(who);
    if (add !== undefined) {
      if (typeof add !== "string" || !add.trim() || add.length > 200) throw new CronofyError("Type a talking point of up to 200 characters.", 422);
      if (items.length >= 20) throw new CronofyError("That's the most this demo's agenda can hold.", 422);
      items = [...items, { by: "you", text: add.trim(), done: false }];
    } else {
      const n = toggle ?? remove;
      if (!Number.isInteger(n) || !items[n]) throw new CronofyError("That talking point isn't on the agenda.", 422);
      items = toggle === undefined ? items.filter((_, i) => i !== n) : items.map((x, i) => (i === n ? { ...x, done: !x.done } : x));
    }
    data.agendas = { ...data.agendas, [id]: items };
    save();
    return { ok: true };
  },
  start,
  refresh,
  // Embed made the request. Look it up in Cronofy and save it to this person.
  // A request's settings can't be edited, so close it and go back to the form.
  async changeDetails(id) {
    const { requestId, status } = await refresh(id);
    if (status !== "pending") throw new CronofyError("Only a request that's waiting for its first time can be changed.", 409);
    await client().cancelRequest(requestId);
    delete data.meetings[id];
    save();
    return { ok: true };
  },
  async embedCreated(id, { requestId }) {
    if (!/^srq_\w+$/.test(requestId || "")) throw new CronofyError("Cronofy Embed didn't return a request.", 422);
    const request = await client().getRequest(requestId);
    if (!request) throw new CronofyError("Your sandbox doesn't have that request. Check that the Embed keys and access token come from the same Hill Valley Futures page.", 404);
    Object.assign(sync(id, request), { viaEmbed: true, details: null });
    save();
    return { ok: true };
  },
  async slots(id) {
    const current = await refresh(id);
    if (!current.slotsUrl) throw new CronofyError("This meeting isn't waiting for a time.", 409);
    const result = await client().slots(current.slotsUrl);
    current.selectUrl = result.integration_operations?.simple_select_slot_url || null;
    save();
    return { suggested: result.suggested_slots || [], all: result.available_slots || [] };
  },
  async book(id, { start: time }) {
    const current = meeting(id);
    if (!current.selectUrl) throw new CronofyError("Load the available times first.", 409);
    await client().selectSlot(current.selectUrl, time);
    return waitFor(id, (i) => i.status === "complete" && i.start);
  },
  async reopen(id) {
    const current = await refresh(id);
    if (!current.rescheduleUrl) throw new CronofyError("There's no booked meeting to move.", 409);
    await client().reopen(current.rescheduleUrl);
    return waitFor(id, (i) => i.slotsUrl);
  },
  async notetaker(id, { joinUrl }) {
    person(id);
    const env = readEnv();
    if (!env.CRONOFY_CLIENT_SECRET) throw new CronofyError("Add your client secret in Settings first.", 400);
    let url;
    try { url = new URL(joinUrl); } catch { /* handled below */ }
    if (url?.protocol !== "https:") throw new CronofyError("Paste the full meeting link, starting with https://", 422);
    const agent = await client(env).sendNotetaker(url.href, env.YOUR_EMAIL);
    const dashboard = agent.resources?.find((r) => r.type === "dashboard")?.url || null;
    data.notetakers = { ...data.notetakers, [id]: { state: agent.state, dashboard } };
    save();
    return { state: agent.state, dashboard };
  },
  // Accepts the transcript file downloaded from Cronofy, and keeps only what the page shows.
  async transcript(id, { file }) {
    const source = file?.transcript || file;
    if (!Array.isArray(source?.paragraphs)) {
      throw new CronofyError("That doesn't look like a Cronofy transcript. Use the file you downloaded from the transcript page.", 422);
    }
    const paragraphs = source.paragraphs.map((p) => ({
      speaker: String(p.speaker?.name || p.speaker?.identifier || "Speaker"),
      start: Number.isFinite(p.start) ? p.start : null,
      text: (p.sentences || []).map((s) => String(s.text || "")).join(" "),
    })).filter((p) => p.text);
    if (!paragraphs.length) throw new CronofyError("That transcript is empty. Nobody may have spoken on the call.", 422);
    data.transcripts = { ...data.transcripts, [id]: { summary: String(source.summary || ""), paragraphs,
      minutes: Math.ceil(Math.max(0, ...source.paragraphs.map((p) => Number(p.end) || 0)) / 60) } };
    if (data.scorecards) delete data.scorecards[id];
    save();
    return { ok: true };
  },
  async removeTranscript(id) {
    if (data.transcripts) delete data.transcripts[id];
    if (data.scorecards) delete data.scorecards[id];
    save();
    return { ok: true };
  },
  async sampleTranscript(id) {
    person(id);
    data.transcripts = { ...data.transcripts, [id]: { sample: true } };
    save();
    return { ok: true };
  },
  // Stands in for the product's own AI, which would score the real transcript.
  async populateScorecard(id) {
    if (person(id).module !== "hiring") throw new CronofyError("Scorecards are only for interviews.", 404);
    if (!data.transcripts?.[id]?.sample) throw new CronofyError("Generate the transcript first.", 409);
    data.scorecards = { ...data.scorecards, [id]: { saved: false, rows: samples.hiring.scorecard } };
    save();
    return { ok: true };
  },
  async saveScorecard(id, { scores }) {
    const card = data.scorecards?.[id];
    if (!card) throw new CronofyError("There's no scorecard to save yet.", 409);
    if (!Array.isArray(scores) || scores.length !== card.rows.length || !scores.every((s) => Number.isInteger(s) && s >= 1 && s <= 5)) {
      throw new CronofyError("Each score should be from 1 to 5.", 422);
    }
    data.scorecards[id] = { saved: true, rows: card.rows.map((row, n) => ({ ...row, score: scores[n] })) };
    save();
    return { ok: true };
  },
  // The two agent actions go through Cronofy's MCP Server, on the meeting's own booking link.
  async agentTimes(id, { timeZone }) {
    const current = await start(id);
    if (current.status === "complete") throw new CronofyError("Already booked. To move it, run the reopen command first.", 409);
    const result = await client().mcpTool("suggest_times_to_meet", { scheduling_link: current.link, time_zone: timeZone });
    meeting(id).agentToken = result.scheduling_token_id;
    save();
    return result;
  },
  async agentBook(id, { timeZone, time }) {
    const token = meeting(id).agentToken;
    if (!token) throw new CronofyError("Ask for times first.", 409);
    await client().mcpTool("choose_suggested_time", {
      scheduling_token_id: token, time_zone: timeZone, chosen_suggested_time: time,
    });
    delete meeting(id).agentToken;
    return waitFor(id, (i) => i.status === "complete" && i.start);
  },
};

async function setup(body) {
  const env = readEnv();
  const pick = (value, key) => String(value || "").trim() || env[key] || "";
  const next = {
    CRONOFY_REGION: pick(body.region, "CRONOFY_REGION"),
    CRONOFY_ACCESS_TOKEN: pick(body.accessToken, "CRONOFY_ACCESS_TOKEN"),
    CRONOFY_CLIENT_SECRET: pick(body.clientSecret, "CRONOFY_CLIENT_SECRET"),
    YOUR_EMAIL: pick(body.email, "YOUR_EMAIL"),
  };
  if (!REGIONS[next.CRONOFY_REGION]) throw new CronofyError("Choose your data center.", 422);
  if (!next.CRONOFY_ACCESS_TOKEN) throw new CronofyError("Paste your sandbox access token.", 422);
  if (!/^\S+@\S+\.\S+$/.test(next.YOUR_EMAIL)) throw new CronofyError("Enter the email address for test invitations.", 422);
  if (Object.values(next).some((v) => /\s/.test(v))) throw new CronofyError("Those values can't contain spaces.", 422);

  const members = await client(next).members();
  const host = members?.find((m) => m.email?.startsWith("doc@")) || members?.[0];
  if (!host) throw new CronofyError("That sandbox has no members to meet with.", 422);
  writeEnv({ ...env, ...next, HOST_SUB: host.sub, HOST_EMAIL: host.email });
  return { ok: true };
}

// What the assistant can do, for one person only.
function assistantTools(id, timeZone) {
  const booking = () => {
    const m = data.meetings[id];
    return m ? { status: m.status === "complete" ? "booked" : "waiting for a time", start: m.start || null, scheduling_link: m.status === "complete" ? null : m.link } : { status: "nothing requested yet" };
  };
  return {
    get_booking: async () => { if (data.meetings[id]) await refresh(id); return booking(); },
    create_request: async ({ minutes, days, interviewers }) => {
      if (data.meetings[id] && !["cancelled", "expired"].includes(data.meetings[id].status)) throw new CronofyError("There's already a request for this person, and its settings can't be changed.", 409);
      await start(id, { minutes, days, interviewers, timeZone });
      return booking();
    },
    suggest_times_to_meet: async () => {
      const { suggested_times, all_times, time_zone, text } = await actions.agentTimes(id, { timeZone });
      return { time_zone, suggested_times, all_times, text, scheduling_link: data.meetings[id]?.link };
    },
    choose_suggested_time: async ({ time }) => { await actions.agentBook(id, { timeZone, time }); return booking(); },
    start_rescheduling: async () => { await actions.reopen(id); return booking(); },
  };
}

async function askAssistant(id, { message, timeZone }) {
  const who = person(id);
  const config = readConfig();
  if (typeof message !== "string" || !message.trim() || message.length > 1000) throw new CronofyError("Type a message of up to 1,000 characters.", 422);
  const zone = requestDetails(id, { timeZone }).timeZone || "UTC";
  client(); // Stops here if the sandbox isn't connected.
  return assistant.ask({ id, message: message.trim(), tools: assistantTools(id, zone), port: PORT,
    who, meetingName: config.meetings[who.module].name, timeZone: zone, productName: config.productName });
}

function state() {
  const env = readEnv();
  const config = readConfig();
  return {
    connected: Boolean(env.CRONOFY_ACCESS_TOKEN),
    hasClientSecret: Boolean(env.CRONOFY_CLIENT_SECRET),
    region: env.CRONOFY_REGION || null,
    regions: Object.entries(REGIONS).map(([id, [name, , site]]) => ({ id, name, site })),
    email: env.YOUR_EMAIL || "",
    host: env.HOST_EMAIL || "", interviewers: INTERVIEWERS,
    config: { ...config, people: undefined },
    leaveApproved: Boolean(data.leaveApproved),
    people: people(config).map((c) => {
      const i = data.meetings[c.id];
      const n = data.notetakers?.[c.id];
      return {
        ...c,
        meeting: i ? { status: i.status, start: i.start, link: i.link, canMove: Boolean(i.rescheduleUrl), viaEmbed: Boolean(i.viaEmbed), details: i.details || null } : null,
        transcript: data.transcripts?.[c.id]?.sample || (c.module === "oneToOne" && !data.transcripts?.[c.id]) ? sampleTranscript(c) : data.transcripts?.[c.id] || null,
        scorecard: data.scorecards?.[c.id] || null,
        ...(c.module === "oneToOne" && { agenda: agendaFor(c), next: oneToOne(c), manager: samples.oneToOne.interviewer }),
        assistant: assistant.view(c.id),
        notetaker: n ? { state: n.state, dashboard: n.dashboard } : null,
      };
    }),
    activity: data.activity,
  };
}

const FILES = {
  "/": ["public/index.html", "text/html"],
  "/shared.js": ["public/shared.js", "text/javascript"],
  "/embed.js": ["public/embed.js", "text/javascript"],
  "/cronofy-scheduler-embed.js": ["public/cronofy-scheduler-embed.js", "text/javascript"],
  "/app.js": ["public/app.js", "text/javascript"],
  "/styles.css": ["public/styles.css", "text/css"],
  ...Object.fromEntries(["create-application", "create-sandbox", "access-token", "meeting-agents"].map((n) => [`/guide/${n}.png`, [`public/guide/${n}.png`, "image/png"]])),
  "/guide/cronofy-logo.svg": ["public/guide/cronofy-logo.svg", "image/svg+xml"],
};

const server = http.createServer(async (req, res) => {
  const send = (status, body, type = "application/json") => {
    res.writeHead(status, {
      "Content-Type": `${type}; charset=utf-8`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": `default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'${
        // Only the Embed page may load Cronofy's screens.
        req.url.startsWith("/embed/") ? "; connect-src 'self' https://*.cronofy.com; frame-src https://*.cronofy.com; img-src 'self' data: https://*.cronofy.com" : ""}`,
    });
    res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };
  try {
    // Stops other websites open in the browser from talking to this server.
    const hosts = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
    if (!hosts.includes(req.headers.host)) return send(403, { error: "Forbidden" });
    const { origin } = req.headers;
    if (origin && !hosts.some((h) => origin === `http://${h}`)) return send(403, { error: "Forbidden" });

    const { pathname } = new URL(req.url, "http://localhost");
    if (req.method === "GET") {
      if (pathname === "/api/state") return send(200, state());
      if (pathname === "/api/assistant") return send(200, await assistant.status());
      const embed = pathname.match(/^\/(api\/)?embed\/([\w-]+)$/);
      if (embed?.[1]) return send(200, embedView(embed[2]));
      if (embed) return send(200, fs.readFileSync(path.join(__dirname, "public/embed.html")), "text/html");
      if (!FILES[pathname]) return send(404, { error: "Not found" });
      return send(200, fs.readFileSync(path.join(__dirname, FILES[pathname][0])), FILES[pathname][1]);
    }
    if (req.method !== "POST" || !req.headers["content-type"]?.startsWith("application/json")) {
      return send(405, { error: "Not allowed" });
    }
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > (pathname.endsWith("/transcript") ? 10_000_000 : 20000)) return send(413, { error: "Too large" });
    }
    const body = JSON.parse(raw || "{}");
    // Claude's own requests while it answers a question.
    const tool = pathname.match(/^\/assistant\/(\w+)$/);
    if (tool) {
      if (body.id === undefined) return send(202, "");
      const reply = await assistant.mcp(tool[1], body);
      return reply ? send(200, reply) : send(404, { error: "Not found" });
    }
    if (pathname === "/api/setup") return send(200, await setup(body));

    if (pathname === "/api/embed-keys") return send(200, saveEmbedKeys(body));

    // Clears everything done in the demo. The sandbox connection and config stay.
    if (pathname === "/api/reset") {
      data = { meetings: {}, activity: [] };
      assistant.reset();
      save();
      return send(200, { ok: true });
    }

    // The sandbox can't add events to a calendar directly, so approving leave is a sample.
    if (pathname === "/api/leave") {
      data.leaveApproved = Boolean(body.approved);
      save();
      return send(200, { ok: true });
    }

    const asked = pathname.match(/^\/api\/assistant\/([\w-]+)$/);
    if (asked) return send(200, await askAssistant(asked[1], body));

    const match = pathname.match(/^\/api\/people\/([\w-]+)\/(\w+)$/);
    if (!match || !Object.hasOwn(actions, match[2])) return send(404, { error: "Not found" });
    person(match[1]);
    return send(200, await actions[match[2]](match[1], body));
  } catch (error) {
    if (!(error instanceof CronofyError)) console.error(error);
    return send(error instanceof CronofyError && error.status >= 400 ? error.status : 500, {
      error: error instanceof CronofyError ? error.message : "Something went wrong in the prototype.",
    });
  }
});

server.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is in use. Try: PORT=4601 node server.js` : e.message);
  process.exit(1);
});
server.listen(PORT, "127.0.0.1", () => console.log(`Prototype running at http://localhost:${PORT}`));
