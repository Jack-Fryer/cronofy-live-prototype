let state, times, way = "book", busy = false, drawer = false;

const ICONS = {
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4",
  link: "M10 14a4 4 0 005.700 0l3-3a4 4 0 00-5.700-5.700l-1 1M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1",
  info: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v5M12 8v.01",
  template: "M4 4h16v5H4zM4 13h7v7H4zM15 13h5v7h-5z",
  close: "M6 6l12 12M18 6L6 18", search: "M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l4.500 4.500", expand: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  spark: "M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.800-5.200L4 11l5.200-1.800zM19 3v4M17 5h4",
  tick: "M5 12.5l4.5 4.5L19 7.5",
  arrow: "M5 12h14M13 6l6 6-6 6",
  home: "M4 11l8-7 8 7v9H4zM10 20v-6h4v6", hiring: "M3 8h18v12H3zM9 8V4h6v4M3 13h18",
  performance: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8z",
  absence: "M4 6h16v14H4zM8 3v5M16 3v5M4 11h16M10 14l4 4M14 14l-4 4", settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.7, "stroke-linejoin": "round", "stroke-linecap": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

const MODULES = { hiring: "Hiring", performance: "Performance", absence: "Absence" };
const has = (module) => state.config.modules.includes(module);
// One-to-ones sit inside Performance, on the same person's record.
const homeOf = (p) => (p.module === "oneToOne" ? "performance" : p.module);
const inModule = (module) => state.people.filter((p) => p.module === module);
const isBooked = (p) => p.meeting?.status === "complete";
const toBook = (module) => inModule(module).filter((p) => !isBooked(p));
const zoneOf = (p) => p.meeting?.details?.timeZone;
const meetingName = (p) => state.config.meetings[p.module].name;
// Set when this is the standalone Cronofy Embed page, /embed/<person>.
const embedId = location.pathname.startsWith("/embed/") ? location.pathname.split("/").pop() : null;
const go = (path) => { if (embedId) location.href = `/#/${path}`; else location.hash = `#/${path}`; };
// Redrawing would close Cronofy's scheduling screen, so wait until it's shut.
const embedOpen = () => Boolean(document.querySelector("cronofy-scheduler-button")?.open);
const act = (id, action, body) => post(`/api/people/${id}/${action}`, body);
const load = async () => { state = await (await fetch("/api/state")).json(); };

async function run(work) {
  if (busy) return;
  busy = true;
  const formOpen = !state.connected || location.hash === "#/settings";
  let failed = false;
  $("notice").textContent = "";
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try { await work(); } catch (e) {
    failed = true;
    $("notice").textContent = e.status === 401 && !formOpen ? `${e.message} Update it in Settings.` : e.message;
  }
  busy = false;
  document.querySelectorAll("button").forEach((b) => (b.disabled = false));
  if (failed && formOpen) return; // Keep what they typed.
  await load();
  render();
}

async function loadTimes(id) {
  times = { id, ...(await act(id, "slots")) };
}
const startBooking = (id, details) => run(async () => {
  way = "book";
  await act(id, "start", details);
  delete drafts[id];
  await loadTimes(id);
});
// Times load on their own when a request turns up, such as one the assistant made.
let autoLoaded = null;
async function autoLoadTimes(p) {
  const key = `${p.meeting.link} ${p.meeting.status}`;
  if (busy || chat.asking || autoLoaded === key) return;
  autoLoaded = key; // Once only, so a failure doesn't repeat.
  try { await loadTimes(p.id); } catch { autoLoaded = `${key} failed`; }
  if (!busy) render();
}
const changeDetails = (p) => run(async () => {
  const d = p.meeting.details;
  await act(p.id, "changeDetails");
  if (d) drafts[p.id] = { title: d.title, minutes: d.minutes, days: d.days, interviewers: d.interviewers.join("+"), timeZone: d.timeZone || localZone };
  times = null;
});
const move = (id) => run(async () => { way = "book"; await act(id, "reopen"); await loadTimes(id); });

function status(p) {
  if (isBooked(p)) return h("span", { className: "pill good" }, p.meeting.start ? when(p.meeting.start, zoneOf(p)) : "Booked");
  return p.meeting ? h("span", { className: "pill warn" }, "Choosing a time") : h("span", { className: "pill" }, "Not booked");
}
const bookButton = (p, text) => h("button", { className: "btn primary", onclick: () => go(`person/${p.id}`) }, p.meeting ? "Choose a time" : text);
const personRow = (p, ...end) => h("li", {}, avatar(p), h("div", { className: "grow" }, h("strong", {}, p.name), h("small", {}, p.role)), end);
const openButton = (p) => h("button", { className: "btn", onclick: () => go(`person/${p.id}`), "aria-label": `Open ${p.name}` }, "Open");
const heading = (title, text) => h("div", {}, h("h1", {}, title), h("p", { className: "muted" }, text));

/* Pages */

const TRY = {
  hiring: "Book an interview, then see its transcript and scorecard.",
  performance: "See one-to-ones stay in sync with calendars, and book a review.",
  absence: "Approve leave and book a return-to-work meeting.",
};
function moduleCard(module, text) {
  const people = inModule(module);
  const left = toBook(module).length;
  const done = people.length - left;
  return h("button", { className: `tile ${module}`, onclick: () => go(module) },
    h("span", { className: "tile-top" }, h("span", { className: "tile-icon" }, icon(module)), h("strong", {}, MODULES[module]), icon("arrow")),
    h("span", { className: "tile-try" }, TRY[module]),
    h("span", { className: "tile-count" }, h("b", {}, String(left)), text),
    h("span", { className: "tile-bar" }, h("span", { style: `width:${(100 * done) / people.length}%` })),
    h("span", { className: "tile-foot" }, h("span", { className: "faces" }, people.map((p) => avatar(p))), `${done} of ${people.length} booked`));
}

// Tells the person trying the demo what to do on each main page.
function homeTip() {
  const { modules } = state.config;
  return tip("start", "Where to start",
    h("p", {}, `This is a working prototype showing what Cronofy's infrastructure can power in ${modules.join() === "hiring" ? "a hiring" : "an HR"} product. ${modules.length > 1 ? "Pick an area" : `Open ${MODULES[modules[0]]}`} below to try it.`),
    h("p", {}, "It runs on your own Cronofy sandbox, so the meetings you book are real. Invites are only sent to your email address. To see what happens behind each step, click View API calls."));
}
const hiringTip = () => tip("try-hiring", "What to try in Hiring", h("ol", {},
  h("li", {}, "Click Move to interview on a candidate to open their page."),
  h("li", {}, "Create the interview request, then book a time or use candidate self-scheduling. You can also try AI scheduling or Cronofy Embed here."),
  h("li", {}, "On the same page, generate a transcript and scorecard.")));
const performanceTip = () => tip("try-performance", "What to try in Performance", h("ol", {},
  h("li", {}, "Click Open to see someone's one-to-ones, linked from the calendar."),
  h("li", {}, "Move a sample one-to-one from the app, then from the calendar, to see how both stay in sync."),
  h("li", {}, "On the same page, open the Reviews tab to book a mid-year review.")));

function homePage() {
  const booked = state.people.filter((p) => isBooked(p) && p.meeting.start).sort((a, b) => new Date(a.meeting.start) - new Date(b.meeting.start));
  const cards = [["hiring", "interviews to book"], ["performance", "reviews to book"], ["absence", "return-to-work meetings to book"]];
  return [heading("Home", "Here's what needs you today."),
    h("div", { className: "noted" }, homeTip(), h("div", { className: "tiles" }, cards.filter(([m]) => has(m)).map(([m, text]) => moduleCard(m, toBook(m).length === 1 ? text.replace("s to", " to") : text)))),
    booked.length > 0 && h("section", { className: "card" }, h("h2", {}, "Coming up"),
      h("ul", { className: "list" }, booked.map((p) => personRow(p, h("span", { className: "pill" }, meetingName(p)), status(p), openButton(p)))))];
}

function hiringPage() {
  const columns = [["Screening", (p) => !p.meeting], ["Choosing a time", (p) => p.meeting && !isBooked(p)], ["Interview booked", isBooked]];
  return [heading("Hiring", "Move a candidate to interview, then set it up on their page."),
    h("div", { className: "noted" }, hiringTip(), h("div", { className: "board" }, columns.map(([title, test]) => {
      const cards = inModule("hiring").filter(test);
      return h("section", { className: "column" }, h("h2", {}, title, h("span", { className: "muted" }, String(cards.length))), cards.map((p) =>
        h("article", { className: "person-card" },
          h("button", { className: "open", onclick: () => go(`person/${p.id}`) }, avatar(p), h("span", {}, h("strong", {}, p.name), h("small", {}, p.role))),
          isBooked(p) ? h("div", {}, status(p)) : bookButton(p, "Move to interview"))));
    })))];
}

function performancePage() {
  const people = inModule("performance");
  const regular = (p) => state.people.find((x) => x.reviewId === p.id);
  return [heading("Performance", "Your team's one-to-ones and mid-year reviews."),
    h("div", { className: "noted" }, performanceTip(), h("section", { className: "card" },
      h("div", { className: "row" }, h("h2", { className: "grow" }, "Your direct reports"), h("small", {}, `${people.filter(isBooked).length} of ${people.length} reviews booked`)),
      h("ul", { className: "list reports" }, people.map((p) => {
        const next = regular(p)?.next;
        const open = () => go(`person/${next ? regular(p).id : p.id}`);
        return h("li", {},
          h("button", { className: "open who", "aria-label": `Open ${p.name}`, onclick: open }, avatar(p), h("span", {}, h("strong", {}, p.name), h("small", {}, p.role))),
          next && h("div", { className: "cell" }, h("small", {}, "Next one-to-one"), h("div", {}, `${dayName(next.start)}, ${clock(next.start)}`), h("small", { className: "synced" }, icon("tick"), "Synced with calendar")),
          h("div", { className: "cell" }, h("small", {}, "Mid-year review"), h("div", {}, isBooked(p) ? (p.meeting.start ? when(p.meeting.start, zoneOf(p)) : "Booked") : p.meeting ? "Choosing a time" : "Not booked")),
          h("div", { className: "end" }, h("button", { className: "btn", "aria-label": `Open ${p.name}'s page`, onclick: open }, "Open")));
      }))))];
}

function calendarDays() {
  const day = new Date();
  day.setHours(12, 0, 0, 0);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7) + (day.getDay() % 6 === 0 ? 7 : 0));
  return Array.from({ length: 10 }, (_, i) => { const d = new Date(day); d.setDate(day.getDate() + i + (i > 4 ? 2 : 0)); return d; });
}

const leaveTip = () => tip("leave", "How Cronofy handles leave",
  h("p", {}, "Cronofy's Calendar Events capability gives your product the tools to add approved leave to employees' own calendars. Change the dates in your app and the calendar updates. If someone changes them in their calendar, Cronofy tells your app. ",
    productLink("calendar-events", "See how Calendar Events works")),
  h("p", {}, "The leave here is a sample, because the sandbox's token can't add events to a calendar. Approving it only updates this page."));
const returnTip = () => tip("return", "How Cronofy handles return-to-work meetings",
  h("p", {}, "Cronofy's managed scheduling and rescheduling capability gives your product the tools to book a return-to-work meeting from the absence record. It finds times when the manager is free, books the one that's chosen and keeps every calendar up to date if it moves. ",
    productLink("scheduling-and-rescheduling", "See how scheduling works")),
  h("p", {}, "These are real bookings in your sandbox. Click Book meeting to try one."));

function absencePage() {
  const days = calendarDays();
  const { leaveRequest: request, leaveBooked } = state.config;
  const who = (id) => state.people.find((p) => p.id === id);
  const span = (l) => [days[l.week * 5 + l.from], days[l.week * 5 + l.to]];
  const covers = (l, i) => i >= l.week * 5 + l.from && i <= l.week * 5 + l.to;
  const asker = request && who(request.person);
  const team = state.people.filter((p) => !["hiring", "oneToOne"].includes(p.module));
  const cell = (p, i) => {
    if (leaveBooked.some((l) => l.person === p.id && covers(l, i))) return h("span", { className: "off" }, "Leave");
    if (request?.person === p.id && covers(request, i)) return h("span", { className: state.leaveApproved ? "off" : "wait" }, state.leaveApproved ? "Leave" : "Asked");
    const start = isBooked(p) && p.meeting.start && new Date(p.meeting.start);
    return start && start.toDateString() === days[i].toDateString() ? h("span", { className: "meet" }, clock(start)) : "";
  };
  return [heading("Absence", "Approve leave and plan each return to work."),
    asker && h("div", { className: "noted" }, leaveTip(), h("section", { className: "card" },
      h("div", { className: "row" }, h("h2", {}, "Leave request"), h("span", { className: "pill" }, "Sample")),
      h("div", { className: "row" }, avatar(asker), h("div", { className: "grow" }, h("strong", {}, asker.name), h("div", { className: "muted" }, `${request.type}, ${span(request).map((day) => monthDay(day)).join(" to ")}`)),
        state.leaveApproved
          ? [h("span", { className: "pill good" }, "Approved"), h("button", { className: "btn", onclick: () => run(() => post("/api/leave", { approved: false })) }, "Undo")]
          : h("button", { className: "btn primary", onclick: () => run(() => post("/api/leave", { approved: true })) }, "Approve")),
      state.leaveApproved && h("small", {}, `In your product, this leave would now be in ${asker.name.split(" ")[0]}'s own calendar.`))),
    h("div", { className: "noted" }, returnTip(), h("section", { className: "card" }, h("h2", {}, "Return-to-work meetings"),
      h("ul", { className: "list" }, inModule("absence").map((p) => personRow(p, status(p), isBooked(p) ? openButton(p) : bookButton(p, "Book meeting")))))),
    team.length > 0 && h("section", { className: "card" }, h("h2", {}, "Team calendar"),
      h("div", { className: "scroll" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", { className: "name" }, "Person"), days.map((d) => h("th", {}, shortDay(d))))),
        h("tbody", {}, team.map((p) => h("tr", {}, h("th", { className: "name", scope: "row" }, p.name), days.map((_, i) => h("td", {}, cell(p, i)))))))),
      h("small", {}, "Leave is sample data. Meeting times are real bookings from your sandbox."))];
}

// The sandbox's calendars have no video conferencing, so this explains what a live product does.
// Remembers what's typed in each person's form, so a redraw doesn't lose it.
const drafts = {};
const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones = [...new Set([localZone, "America/Los_Angeles", "America/New_York", "Europe/London", "Europe/Berlin", "Asia/Singapore", "Australia/Sydney"])];

const recipientField = (p) => h("label", {}, { hiring: "Candidate (recipient)" }[p.module] || "Employee (recipient)",
  h("input", { value: `${p.name} · ${state.email}`, readOnly: true }),
  h("small", {}, `${p.name.split(" ")[0]} is fictional, so invitations come to you.`));

// Notes for the person trying the demo. They sit outside the product's own cards, and can be closed.
const closedTips = new Set();
function tip(key, title, ...content) {
  const toggle = () => { closedTips.has(key) ? closedTips.delete(key) : closedTips.add(key); render(); chat.redraw?.(); };
  if (closedTips.has(key)) return h("button", { className: "tip-open", onclick: toggle }, icon("info"), title);
  return h("aside", { className: "tip", "aria-label": title },
    h("div", { className: "row" }, icon("info"), h("strong", { className: "grow" }, title), h("button", { className: "close", "aria-label": "Close this note", onclick: toggle }, icon("close"))),
    content);
}

const productLink = (page, text) => link(`https://www.cronofy.com/product/${page}?utm_source=claude-code&utm_medium=skill&utm_campaign=live-prototype&utm_content=app-note`, text);

function schedulingTip(p) {
  if (p.meeting?.status === "pending_rescheduling" && !embedId) {
    const first = p.name.split(" ")[0];
    return tip("rescheduling", "How Cronofy handles rescheduling",
      h("p", {}, "Your users can choose a new time here. Cronofy then updates everyone's calendar."),
      h("p", {}, `${first} can reschedule too. `, `Cronofy automatically adds a reschedule link to the calendar invitation, so ${p.module === "hiring" ? "candidates can choose a new time without getting back in touch with the recruiter" : "employees can choose a new time without getting back in touch with their manager"}.`));
  }
  return tip("scheduling", "How Cronofy handles scheduling",
    h("p", {}, "Cronofy's managed scheduling and rescheduling capability gives your product the tools to find times, book meetings and keep every calendar up to date when they move. ",
      `It powers self-scheduling, ${p.module === "hiring" ? "panel interviews, interviewer pools" : "meetings with several people"}, reusable templates, booking rules and automatic video links. `,
      productLink("scheduling-and-rescheduling", "See how scheduling works")),
    embedId
      ? h("p", {}, "This page uses an Embedded implementation of Cronofy. A ready-made interface that opens inside your app. Prefer to build your own? ", h("a", { href: `/#/person/${p.id}` }, "Compare it with Headless"))
      : h("p", {}, "This page uses a Headless implementation of Cronofy. A custom interface, with Cronofy's API running underneath. Prefer a ready-made interface? ",
        p.module === "hiring" && !isBooked(p) ? h("a", { href: `/embed/${p.id}` }, "See Cronofy Embed")
          : link("https://docs.cronofy.com/developers/getting-started/first-embed-request/", "Read about Cronofy Embed")));
}

const transcriptName = (p) => ({ hiring: "Interview", performance: "Review", oneToOne: "One-to-one", absence: "Return-to-work" }[p.module]) + " transcript";
const transcriptTip = (p) => tip("transcript", "How Cronofy handles meeting transcription",
  h("p", {}, "Cronofy's Meeting Transcripts capability gives your product a transcript of each call, showing who said what and when. A notetaker joins the meeting, and Cronofy sends the raw transcript back to your platform after it ends."),
  h("p", {}, `Use the transcript to power ${{ hiring: "AI scorecards, feedback summaries and skills matching", performance: "AI summaries, review notes and follow-up actions", oneToOne: "suggested agendas, action items and meeting notes", absence: "AI summaries, meeting notes and follow-up actions" }[p.module]}, all on your own model. `,
    productLink("conferencing-and-meeting-transcripts", "See how transcripts work")));

const scorecardTip = () => tip("scorecard", "How transcripts power scorecards",
  h("p", {}, "Cronofy's raw transcript gives your product the context it needs to power features like this one. It's returned alongside the summary, so scorecards, feedback summaries and skills matching all run on your own model, against what was said. ",
    productLink("conferencing-and-meeting-transcripts", "See how transcripts work")));

function requestForm(p) {
  const { name, minutes } = state.config.meetings[p.module];
  const word = { hiring: "interview", performance: "review", absence: "meeting" }[p.module];
  const draft = drafts[p.id] ||= { title: `${name}: ${p.name}`, minutes, days: 14, interviewers: "doc", timeZone: localZone };
  const select = (key, options) => h("select", { onchange: (e) => { draft[key] = e.target.value; } },
    options.map(([value, text]) => h("option", { value, selected: String(value) === String(draft[key]) }, text)));
  const { doc, marty } = state.interviewers;
  const lengths = [...new Set([30, 45, 60, 90, minutes])].sort((a, b) => a - b);
  return h("section", { className: "card" }, h("h2", {}, `Schedule ${word}`),
    h("form", { onsubmit: (e) => { e.preventDefault(); startBooking(p.id, { title: draft.title, minutes: Number(draft.minutes), days: Number(draft.days), interviewers: draft.interviewers.split("+"), timeZone: draft.timeZone }); } },
      recipientField(p),
      h("label", {}, "Title", h("input", { value: draft.title, required: true, maxLength: 200, oninput: (e) => { draft.title = e.target.value; } })),
      h("div", { className: "pair" },
        h("label", {}, "Duration", select("minutes", lengths.map((n) => [n, `${n} minutes`]))),
        h("label", {}, "Schedule within", select("days", [7, 14, 28].map((n) => [n, `Next ${n} days`])))),
      h("label", {}, p.module === "hiring" ? "Interviewers" : "Who's meeting them",
        select("interviewers", [["doc", `${doc} (host)`], ["marty", `${marty} (host)`], ["doc+marty", `${doc} (host) and ${marty}`]]),
        h("small", {}, "These are test calendars from your Cronofy sandbox. In your product, your users would see their own team here. Cronofy only offers times when everyone chosen is free.")),
      h("div", { className: "field" },
        h("div", { className: "pair" },
          h("label", {}, "Conferencing", h("input", { value: "Default conferencing", disabled: true })),
          h("label", {}, "Notetaker", h("input", { value: "Record and transcribe", disabled: true }))),
        h("small", {}, "In your product, Cronofy creates a video link with the host's usual service when the time is booked. The notetaker then joins the call to record and transcribe it. The sandbox's test calendars don't have video, so these two are only for show.")),
      h("label", {}, "Time zone", select("timeZone", zones.map((z) => [z, z.replaceAll("_", " ")])), h("small", {}, "Times on this page use this time zone.")),
      h("div", { className: "note" }, icon("template"), h("p", {}, h("strong", {}, "Your users can set up templates. "), "In your product, they could save these settings and reuse them, so they don't fill this in each time.")),
      h("button", { className: "btn primary wide" }, `Create ${word} request`)));
}

function schedulingCard(p) {
  const m = p.meeting;
  const { name } = state.config.meetings[p.module];
  const d = m?.details;
  const title = h("div", {}, h("div", { className: "row" }, h("h2", { className: "grow" }, name), status(p)),
    d && h("small", {}, [d.title, `${d.minutes} minutes`, d.interviewers.map((k) => state.interviewers[k]).join(" and ")].join(" · ")));
  if (isBooked(p)) {
    return h("section", { className: "card" }, title,
      h("div", { className: "booked" }, h("strong", {}, `${p.module === "hiring" ? "Interview" : name} booked`), h("p", {}, m.start ? when(m.start, zoneOf(p)) : "Getting the time from Cronofy")),
      h("small", {}, `The invitation goes to ${state.email} and can take a minute or two.`),
      m.canMove && h("div", {}, h("button", { className: "btn", onclick: () => move(p.id) }, `Reschedule ${{ hiring: "interview", performance: "review", absence: "meeting" }[p.module]}`)));
  }
  if (!m || ["cancelled", "expired"].includes(m.status)) return requestForm(p);
  if (m.canMove) {
    return h("section", { className: "card" }, title, h("p", {}, "The booking was declined, so it needs a new time."),
      h("div", {}, h("button", { className: "btn primary", onclick: () => move(p.id) }, "Find a new time")));
  }
  const first = p.name.split(" ")[0];
  const option = (key, text, onclick) => h("button", { className: "btn", "aria-pressed": String(way === key), onclick }, text);
  const moving = m.status === "pending_rescheduling";
  return h("section", { className: "card" }, title,
    moving ? h("p", {}, "Choose a new time to finish rescheduling. Cronofy then updates everyone's calendar.")
      : h("p", {}, "The request is created. ", h("button", { className: "btn link", onclick: () => changeDetails(p) }, "Change details")),
    h("div", { className: "choice", role: "group", "aria-label": "How to schedule" },
      option("book", "Book now", () => { way = "book"; times?.id === p.id ? render() : run(() => loadTimes(p.id)); }),
      option("link", `${p.module === "hiring" ? "Candidate" : "Employee"} self-scheduling`, () => { way = "link"; render(); })),
    way === "link" ? sendLink(p, first) : pickTime(p));
}

function pickTime(p) {
  const shown = times?.id === p.id ? times : null;
  const list = shown ? (shown.all.length ? shown.all : shown.suggested).slice(0, 80) : [];
  if (!shown) queueMicrotask(() => autoLoadTimes(p));
  const days = [...new Set(list.map((s) => dayName(s.start, zoneOf(p))))];
  return [
    h("div", { className: "note" }, icon("calendar"), h("p", {}, h("strong", {}, `Book on the ${p.module === "hiring" ? "candidate" : "employee"}'s behalf. `), "Click a time below, and Cronofy books the meeting and sends an invite to all attendees.")),
    days.length > 0 && h("div", {}, days.map((day) => h("div", { className: "day" }, h("h3", {}, day), h("div", { className: "slots" },
      list.filter((s) => dayName(s.start, zoneOf(p)) === day).map((s) =>
        h("button", { className: "btn", onclick: () => run(async () => { await act(p.id, "book", { start: s.start }); times = null; }) }, clock(s.start, zoneOf(p)))))))),
    shown && !list.length && h("p", {}, "No times are open. Check the sandbox members' working hours."),
    h("div", { className: "row" },
      h("button", { className: "btn link", onclick: () => run(() => loadTimes(p.id)) }, shown ? "Refresh" : autoLoaded?.endsWith("failed") ? "Show times" : "Loading times..."))];
}

function sendLink(p, first) {
  const url = h("input", { type: "text", readOnly: true, value: p.meeting.link, onfocus: () => url.select() });
  const [who, organizer] = p.module === "hiring" ? ["candidate", "the recruiter"] : ["employee", "their manager"];
  return [
    h("div", { className: "note" }, icon("link"), h("p", {}, h("strong", {}, `Let ${who}s choose their own time. `), `Send ${first} this link. Cronofy books the time they pick, so there's no emailing back and forth with ${organizer}.`)),
    h("label", {}, `${first}'s booking link`, url),
    h("div", {}, h("a", { className: "btn primary", href: p.meeting.link, target: "_blank", rel: "noreferrer" }, "Open link and pick a time")),
    h("small", {}, `In a live product, your app would send this to ${first} by email or text. This page updates once a time is picked.`)];
}

function popup(title, ...content) {
  const dialog = h("dialog", { className: "popup", "aria-label": title, onclose: () => dialog.remove(), onclick: (e) => e.target === dialog && dialog.close() },
    h("div", { className: "inside" },
      h("div", { className: "row" }, h("h2", { className: "grow" }, title), h("button", { className: "close", "aria-label": "Close", onclick: () => dialog.close() }, icon("close"))),
      content));
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

function openRealCall(id) {
  const body = h("div", { className: "scroll" });
  const problem = h("p", { className: "problem", role: "alert" });
  const dialog = popup("Try it on a real call", problem, body);
  const close = () => dialog.close();
  // Page messages sit behind the pop-up, so show them inside it.
  const submit = async (work, done = fill) => {
    problem.textContent = "";
    await run(work);
    problem.textContent = $("notice").textContent;
    $("notice").textContent = "";
    if (!problem.textContent) done();
  };
  const fill = () => body.replaceChildren(realCallSteps(state.people.find((x) => x.id === id), submit, close));
  fill();
}

function realCallSteps(p, submit, close) {
  const join = h("input", { type: "url", placeholder: "https://meet.google.com/..." });
  const upload = h("input", {
    type: "file", accept: ".json,application/json",
    onchange: () => {
      const [chosen] = upload.files;
      if (chosen) submit(async () => {
        let file;
        try { file = JSON.parse(await chosen.text()); } catch { throw new Error("The app can't read that file. It needs the JSON transcript from Cronofy."); }
        await act(p.id, "transcript", { file });
      }, close);
    },
  });
  return h("div", { className: "stack" },
    h("p", { className: "muted" }, "This prototype only runs on your computer, so Cronofy can't send the transcript to it. Download it from your Cronofy dashboard and add it here instead."),
    h("ol", { className: "steps" },
      h("li", {}, h("strong", {}, "Send the notetaker to your call"),
        state.hasClientSecret
          ? h("form", { onsubmit: (e) => { e.preventDefault(); submit(() => act(p.id, "notetaker", { joinUrl: join.value })); } },
            h("label", {}, "Google Meet, Zoom or Teams link", join, h("small", {}, "You get 24 hours of free recording with Cronofy. For Zoom, Cronofy emails you the first time to ask for permission to join. Tell everyone on the call that it's being recorded. Cronofy uses your email address to send the notetaker on your behalf.")),
            h("div", {}, h("button", { className: "btn" }, p.notetaker ? "Send again" : "Send notetaker")))
          : [h("p", {}, "First, turn on Meeting Agents in your Cronofy application. You get 24 hours of free recording with Cronofy."), picture("meeting-agents", "Turn on Meeting Agents"),
            h("p", {}, "Then add your client secret in Settings."),
            h("div", {}, h("button", { className: "btn", onclick: () => { close(); go("settings"); } }, "Open Settings"))],
        p.notetaker && h("p", {}, h("span", { className: "pill good" }, "Notetaker sent"))),
      h("li", {}, h("strong", {}, "Let it in and have your conversation"), h("p", {}, "A minute is enough. Then end the call.")),
      h("li", {}, h("strong", {}, "Download the transcript"),
        h("p", {}, p.notetaker && link(p.notetaker.dashboard, "Open this call in Cronofy") ? [link(p.notetaker.dashboard, "Open this call in Cronofy"), " and click the download button."]
          : "Once the notetaker is sent, a link to the call in your Cronofy dashboard appears here.")),
      h("li", {}, h("label", {}, "Add it here", upload, h("small", {}, "The file stays on this computer.")))));
}

const stamp = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

// Splits text around each match so the search term can be highlighted.
function highlight(text, term) {
  if (!term) return [text];
  const parts = [];
  const lower = text.toLowerCase();
  let from = 0;
  for (let at = lower.indexOf(term); at >= 0; at = lower.indexOf(term, from)) {
    parts.push(text.slice(from, at), h("mark", {}, text.slice(at, at + term.length)));
    from = at + term.length;
  }
  return [...parts, text.slice(from)];
}

// The full transcript opens over the page, outside #app, so redraws don't close it.
function openTranscript(p, start = "", at = null, quote = "") {
  const title = transcriptName(p);
  const lines = h("div", { className: "talk", tabIndex: 0, role: "region", "aria-label": "Conversation" });
  const show = (value) => {
    const term = value.trim().toLowerCase();
    const found = p.transcript.paragraphs.filter((x) => `${x.speaker} ${x.text}`.toLowerCase().includes(term));
    lines.replaceChildren(...(found.length ? found.map((x) => h("div", { className: x.start === at ? "here" : "" },
      h("div", {}, h("strong", {}, x.speaker), Number.isFinite(x.start) && h("span", { className: "muted" }, ` · ${stamp(x.start)}`)),
      h("p", {}, highlight(x.text, term || (x.start === at ? quote.toLowerCase() : ""))))) : [h("p", { className: "muted" }, "No matches.")]));
    lines.scrollTop = 0;
  };
  const search = h("input", { type: "search", value: start, placeholder: "Search transcript...", "aria-label": "Search transcript", oninput: () => show(search.value) });
  show(start);
  popup(title, search, lines);
  if (at !== null) { lines.querySelector(".here")?.scrollIntoView({ block: "center" }); lines.focus({ preventScroll: true }); }
}

function transcriptBox(p) {
  const search = h("input", { type: "search", placeholder: "Search transcript...", "aria-label": "Search transcript" });
  return h("div", { className: "conversation" },
    h("div", { className: "row" }, h("h3", { className: "label grow" }, "Transcript"), h("button", { className: "btn link expand", onclick: () => openTranscript(p) }, "Expand", icon("expand"))),
    h("small", {}, `Attendees: ${[...new Set(p.transcript.paragraphs.map((x) => x.speaker))].join(", ")}`),
    h("form", { className: "search", onsubmit: (e) => { e.preventDefault(); openTranscript(p, search.value); } }, search, h("button", { "aria-label": "Search" }, icon("search"))));
}

const emptyBox = (text, detail, ...buttons) => h("div", { className: "empty" }, icon("spark"), h("p", {}, text), h("small", {}, detail),
  h("div", { className: "actions" }, buttons));

function transcriptCard(p) {
  const own = p.transcript;
  if (own) {
    const block = (title, ...content) => h("div", { className: "block" }, h("h3", { className: "label" }, title), content);
    return h("section", { className: "card" },
      h("div", {}, h("div", { className: "row" }, h("h2", { className: "grow" }, own.sample ? (p.module === "oneToOne" ? "Last one-to-one" : meetingName(p)) : "Your call"), h("span", { className: own.sample ? "pill" : "pill good" }, own.sample ? "Sample" : "From your call")),
        h("small", {}, [own.sample ? "Example recording" : "Recorded with Cronofy", own.minutes && `${own.minutes} ${own.minutes === 1 ? "min" : "mins"}`].filter(Boolean).join(" · "))),
      own.headline && h("p", {}, own.headline),
      own.points && block(own.pointsTitle, h("ul", { className: "ticks" }, own.points.map((x) => h("li", {}, icon("tick"), x)))),
      own.summary && block(own.sample && p.module === "hiring" ? "Interview summary" : "Summary", h("p", {}, own.summary)),
      own.topics && block("Key topics discussed", h("div", { className: "topics" }, own.topics.map((x) => h("span", {}, x)))),
      transcriptBox(p),
      h("small", {}, own.sample ? `In a live product, Cronofy sends the transcript and summary soon after the call ends. Your own AI can draw out the ${own.pointsTitle.toLowerCase()} and topics from them.`
        : "In a live product, Cronofy sends the transcript and summary to your app soon after the call ends."),
      h("div", { className: "row" }, h("button", { className: "btn", onclick: () => openRealCall(p.id) }, "Try it on a real call"), !(own.sample && p.module === "oneToOne") && h("button", { className: "btn link", onclick: () => run(() => act(p.id, "removeTranscript")) }, p.module === "oneToOne" ? "Go back to the sample" : "Remove transcript")));
  }
  return h("section", { className: "card" }, h("h2", {}, transcriptName(p)),
    emptyBox("No transcript yet", `See what a raw transcript looks like inside the app using a sample ${{ hiring: "interview", performance: "review", absence: "meeting" }[p.module]} transcript, or send a notetaker to a real call.`,
      h("button", { className: "btn primary", onclick: () => run(() => act(p.id, "sampleTranscript")) }, "Generate transcript"),
      h("button", { className: "btn", onclick: () => openRealCall(p.id) }, "Try it on a real call")));
}

const agendaDrafts = {};
function agendaCard(p) {
  const change = (body) => run(() => act(p.id, "agenda", body));
  const faces = { you: { id: "manager", name: p.manager }, them: p };
  const field = h("input", { value: agendaDrafts[p.id] || "", maxLength: 200, placeholder: "Add a talking point...", "aria-label": "Add a talking point", autocomplete: "off", oninput: () => { agendaDrafts[p.id] = field.value; } });
  const own = p.transcript;
  const ideas = own.suggested?.filter((s) => !p.agenda.some((a) => a.text === s.text));
  const suggested = h("div", { className: "suggested" }, h("h3", { className: "row" }, icon("spark"), "Suggested from your last one-to-one"),
      !own.sample ? h("p", { className: "muted" }, "In a live product, your own AI could suggest talking points from this transcript. The prototype only does this for the sample.")
        : ideas.length ? h("ul", {}, ideas.map((s) => h("li", {}, h("span", { className: "grow" }, s.text, " ", h("button", { className: "stamp", "aria-label": `Open the transcript at ${stamp(s.start)}`, onclick: () => openTranscript(p, "", s.start) }, stamp(s.start))),
          h("button", { className: "btn", "aria-label": `Add ${s.text} to agenda`, onclick: () => change({ add: s.text }) }, "Add to agenda"))))
          : h("p", { className: "muted" }, "Everything suggested is on the agenda."));
  return h("section", { className: "card" }, h("h2", {}, "Agenda"),
    p.agenda.length > 0 && h("ul", { className: "agenda" }, p.agenda.map((a, n) => h("li", {},
      h("label", {}, h("input", { type: "checkbox", checked: a.done, onchange: () => change({ toggle: n }) }), avatar(faces[a.by]), h("span", { className: a.done ? "done" : "" }, a.text)),
      h("button", { className: "close", "aria-label": `Remove ${a.text}`, onclick: () => change({ remove: n }) }, icon("close"))))),
    h("form", { className: "add", onsubmit: (e) => { e.preventDefault(); const add = field.value; if (add.trim()) run(async () => { await act(p.id, "agenda", { add }); delete agendaDrafts[p.id]; }); } }, field, h("button", { className: "btn" }, "Add")),
    suggested);
}

const oneToOneTip = () => tip("oneToOne", "How Cronofy handles one-to-ones",
  h("p", {}, "Cronofy's Calendar Events capability gives your product a live link to the one-to-ones in your users' calendars, so every employee's record stays complete. Reschedule one in your app and the calendar updates. If someone moves it in their calendar, your app updates to match. ",
    productLink("calendar-events", "See how Calendar Events works")),
  h("p", {}, "The one-to-ones here are samples, because the sandbox's token can't read or change calendar events. You can still try moving one both ways."));

function openMove(p) {
  const days = [...new Set(p.next.offers.map((o) => dayName(o)))];
  const dialog = popup("Reschedule one-to-one", h("p", {}, `Choose a new time for ${p.name.split(" ")[0]} and ${p.manager.split(" ")[0]}.`),
    days.map((day) => h("div", { className: "day" }, h("h3", {}, day), h("div", { className: "slots" }, p.next.offers.filter((o) => dayName(o) === day).map((o) =>
      h("button", { className: "btn", onclick: () => { dialog.close(); run(() => act(p.id, "moveOneToOne", { start: o, movedIn: "app" })); } }, clock(o)))))),
    h("small", {}, "These are sample times. In your product, Cronofy would offer times when both people are free."));
}

const openJoin = (p) => { const dialog = popup("Join meeting", h("p", {}, "This is a sample one-to-one, so there's no call to join. In your product, this button would open the video link from the calendar event."),
  h("div", {}, h("button", { className: "btn primary", onclick: () => { dialog.close(); openRealCall(p.id); } }, "Try the notetaker on a real call"))); };

// A weekly meeting that already exists in the calendar, shown on the employee's record.
function oneToOnePage(p) {
  const { next } = p;
  const first = p.name.split(" ")[0], manager = p.manager.split(" ")[0];
  const change = { app: `Rescheduled here. In your product, ${manager}'s calendar would update too.`, calendar: `Moved in ${manager}'s calendar. This page has been updated.` }[next.movedIn];
  return h("div", { className: "candidate linked" },
    h("div", { className: "stack work" },
      h("div", { className: "noted" }, oneToOneTip(), h("section", { className: "card" },
        h("div", { className: "row pairing" }, h("h2", { className: "grow" }, `${first} / ${manager}`),
          h("button", { className: "btn", onclick: () => openMove(p) }, "Reschedule"), h("button", { className: "btn primary", onclick: () => openJoin(p) }, "Join meeting")),
        h("div", { className: "row next" }, icon("calendar"), h("strong", {}, `${dayName(next.start)}, ${clock(next.start)}`), h("span", { className: "pill info" }, "Next")),
        change && h("p", { className: "changed", role: "status" }, icon("tick"), change))),
      agendaCard(p),
      h("div", { className: "noted" }, transcriptTip(p), transcriptCard(p))),
    h("div", { className: "stack record" },
      h("section", { className: "card" }, h("h2", {}, "In the calendar"),
        h("div", { className: "lines" }, h("strong", {}, `One-to-one: ${p.name}`), h("span", {}, when(next.start)), h("span", {}, `Weekly · ${next.minutes} minutes`), h("span", {}, "Microsoft Teams"), h("span", {}, "Recording on")),
        h("p", { className: "synced" }, icon("tick"), `Synced with ${manager}'s calendar`),
        h("button", { className: "btn", onclick: () => run(() => act(p.id, "moveOneToOne", { movedIn: "calendar" })) }, "Move it in the calendar"),
        h("small", {}, `This demo button acts as ${manager} moving the meeting in their own calendar.`)),
      h("section", { className: "card" }, h("h2", {}, "Past one-to-ones"),
        h("ul", { className: "past" }, next.past.map((date, n) => h("li", {}, dayName(date), n === 0 && h("button", { className: "stamp", onclick: () => openTranscript(p) }, "Transcript"))))),
      details(p)));
}

// Moves between someone's one-to-ones and their review.
function personTabs(p) {
  const review = p.reviewId || p.id;
  const pair = [["One-to-ones", state.people.find((x) => x.reviewId === review)], ["Reviews", state.people.find((x) => x.id === review)]];
  return homeOf(p) === "performance" && pair.every(([, x]) => x) && h("nav", { className: "tabs", "aria-label": `${p.name}'s meetings` },
    pair.map(([name, x]) => h("button", { "aria-current": x === p ? "page" : undefined, onclick: () => go(`person/${x.id}`) }, name)));
}

function scorecardCard(p) {
  if (!p.transcript) return false;
  const card = p.scorecard;
  const title = (...end) => h("div", { className: "row" }, h("h2", { className: "grow" }, "Interview scorecard"), end);
  if (!p.transcript.sample) {
    return h("section", { className: "card" }, title(),
      h("p", { className: "muted" }, "In a live product, your own AI could score this transcript. The prototype only fills in a scorecard for the sample interview."));
  }
  if (!card) {
    return h("section", { className: "card" }, title(),
      emptyBox("Fill in the scorecard from the transcript.", "You can change any score before saving.",
        h("button", { className: "btn primary", onclick: () => run(() => act(p.id, "populateScorecard")) }, "Populate scorecard")));
  }
  // Each quote opens the transcript at the moment it was said.
  const quoted = (text) => {
    const said = p.transcript.paragraphs.find((x) => x.text.includes(text));
    return said ? h("button", { className: "quote", "aria-label": `"${text}" Open the transcript at ${stamp(said.start)}`, onclick: () => openTranscript(p, "", said.start, text) }, `"${text}" `, h("span", {}, stamp(said.start))) : h("small", {}, `"${text}"`);
  };
  const scores = card.rows.map((row) => h("select", { "aria-label": `Score for ${row.skill}` }, [1, 2, 3, 4, 5].map((n) => h("option", { value: n, selected: n === row.score }, `${n} out of 5`))));
  return h("section", { className: "card" }, title(h("span", { className: card.saved ? "pill good" : "pill warn" }, card.saved ? "Saved" : "Ready to review")),
    h("ul", { className: "scores" }, card.rows.map((row, n) => h("li", {}, h("div", {}, h("strong", {}, row.skill), quoted(row.evidence)), scores[n]))),
    h("div", {}, h("button", { className: "btn primary", onclick: () => run(() => act(p.id, "saveScorecard", { scores: scores.map((s) => Number(s.value)) })) }, card.saved ? "Save changes" : "Save scorecard")),
    h("small", {}, "These are sample scores. In a live product, your own AI would suggest them."));
}

// The steps follow the real booking, the way a product's own record would.
function progress(p) {
  const meeting = [meetingName(p), isBooked(p) ? (p.meeting.start ? when(p.meeting.start, zoneOf(p)) : "Booked") : p.meeting ? "Choosing a time" : "Not yet scheduled",
    isBooked(p) ? "booked" : p.meeting ? "now" : ""];
  const applied = monthDay(new Date(Date.now() - (p.appliedDaysAgo || 10) * 864e5));
  const { title, steps } = {
    hiring: { title: "Hiring pipeline", steps: [["Applied", applied, "done"], ["Screening", p.meeting ? "Completed" : "In progress", p.meeting ? "done" : "now"], meeting, ["Offer", "Not started", ""]] },
    performance: { title: "Review cycle", steps: [["Goals agreed", "Completed", "done"], ["Self-review", "Submitted", "done"], meeting, ["New goals", "Not started", ""]] },
    absence: { title: "Return to work", steps: [["Leave approved", "Completed", "done"], ["Return date agreed", "Completed", "done"], meeting, ["Two-week check-in", "Not started", ""]] },
  }[p.module];
  return h("section", { className: "card" }, h("h2", {}, title),
    h("ol", { className: "pipeline" }, steps.map(([name, detail, stage], n) => h("li", { className: stage, "aria-current": stage === "now" || stage === "booked" ? "step" : undefined },
      h("span", { className: "dot" }, stage === "done" ? icon("tick") : String(n + 1)), h("div", {}, h("strong", {}, name), h("small", {}, detail))))));
}

function details(p) {
  const rows = [["Role", p.role], ["Team", p.team], ["Location", p.location], ["Source", p.source]].filter(([, value]) => value);
  return h("section", { className: "card" }, h("h2", {}, p.module === "hiring" ? "Application details" : "Employee details"),
    h("dl", { className: "facts" }, rows.map(([name, value]) => h("div", {}, h("dt", {}, name), h("dd", {}, value)))),
    p.note && h("p", { className: "muted" }, p.note));
}

// The scheduling assistant. The server passes each message to Claude, which works through Cronofy.
const chat = { drafts: {}, asking: null, problem: null, inApp: false, access: null, redraw: null };

async function ask(id, message) {
  if (chat.asking || !message.trim()) return;
  chat.asking = { id, message };
  chat.problem = null;
  delete chat.drafts[id];
  render();
  try {
    const result = await post(`/api/assistant/${id}`, { message, timeZone: zoneOf(state.people.find((x) => x.id === id)) || localZone });
    if (result.needs) chat.access = { ready: false, needs: result.needs };
    if (result.needs || result.error) chat.problem = { id, ...result };
  } catch (e) { chat.problem = { id, error: e.message }; }
  if (chat.problem) chat.drafts[id] = message;
  chat.asking = null;
  times = autoLoaded = null; // It may have changed what's free.
  await load();
  if (!busy && !embedOpen()) render();
}

async function checkAccess() {
  chat.access = null;
  chat.redraw?.();
  try { chat.access = await (await fetch("/api/assistant")).json(); } catch { chat.access = { ready: false, needs: "signin" }; }
  if (chat.access.ready) chat.problem = null;
  chat.redraw?.();
}

function accessSteps({ needs }) {
  return h("div", { className: "stack" },
    needs === "install"
      ? h("p", {}, "This needs the Claude Code command on your computer. ", link("https://code.claude.com/docs/en/setup", "See how to install it"))
      : [h("p", {}, "The assistant uses your own Claude account. Open a terminal, run this command and sign in. You only need to do it once."), copyable("claude auth login")],
    h("div", {}, h("button", { className: "btn primary", onclick: checkAccess }, needs === "install" ? "I've installed it" : "I've signed in")));
}

function copyable(text) {
  const button = h("button", { className: "btn", onclick: async () => {
    try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; } catch { button.textContent = "Select and copy"; }
  } }, "Copy");
  return h("div", { className: "copyable" }, h("code", {}, text), button);
}

function assistantChat(p) {
  const first = p.name.split(" ")[0];
  const { messages, doing } = p.assistant;
  const asking = chat.asking?.id === p.id ? chat.asking : null;
  const problem = chat.problem?.id === p.id ? chat.problem.error : null;
  const what = { hiring: "interview", performance: "review", absence: "meeting" }[p.module];
  const ideas = isBooked(p) ? ["Move it to the next free morning", "When is it booked for?"]
    : ["Book the first free morning", "What's free next week?", `Get a link I can send ${first}`];
  const bubble = (from, content, used) => h("div", { className: `bubble ${from}` }, h("p", {}, content.split(/(https:\/\/[^\s)]*[^\s).,])/).map((part, n) => (n % 2 ? link(part, part) : part))), used?.length ? h("small", {}, used.join(" · ")) : "");
  const thread = h("div", { className: "thread", role: "log", "aria-label": "Conversation with the assistant", tabIndex: 0 },
    bubble("assistant", `Hi! I can book ${first}'s ${what}, find times or move it. What would you like to do?`),
    messages.map((m) => bubble(m.from, m.text, m.used)),
    asking && [bubble("user", asking.message), h("p", { className: "doing" }, `${doing || "Thinking"}...`)],
    problem && h("p", { className: "problem", role: "alert" }, problem));
  const field = h("input", { value: chat.drafts[p.id] || "", maxLength: 1000, placeholder: "Ask in your own words", "aria-label": "Message the assistant", autocomplete: "off",
    oninput: () => { chat.drafts[p.id] = field.value; } });
  // A redraw replaces the page, so keep the cursor and the latest message in view.
  const typing = document.activeElement?.closest?.(".ask") && [document.activeElement.selectionStart, document.activeElement.selectionEnd];
  queueMicrotask(() => { thread.scrollTop = thread.scrollHeight; if (typing) { field.focus({ preventScroll: true }); field.setSelectionRange(...typing); } });
  return h("div", { className: "assistant" },
    thread,
    !asking && h("div", { className: "ideas" }, ideas.map((idea) => h("button", { onclick: () => ask(p.id, idea) }, idea))),
    h("form", { className: "ask", onsubmit: (e) => { e.preventDefault(); ask(p.id, field.value); } },
      field, h("button", { className: "btn primary", disabled: Boolean(chat.asking) }, "Send")));
}

function openAi(id) {
  const body = h("div", { className: "ai" });
  chat.redraw = () => {
    const p = state.people.find((x) => x.id === id);
    const first = p.name.split(" ")[0];
    const what = { hiring: "interview", performance: "review", absence: "return-to-work meeting" }[p.module];
    const option = (inApp, title, detail) => h("button", { className: "option", "aria-pressed": String(chat.inApp === inApp), onclick: () => { chat.inApp = inApp; inApp && !chat.access?.ready ? checkAccess() : chat.redraw(); } },
      h("strong", {}, title), h("small", {}, detail));
    body.replaceChildren(
      tip("ai", "How Cronofy handles AI scheduling",
        h("p", {}, "Cronofy's MCP Server gives AI assistants the tools to find free times and book meetings. Your users ask in their own words, and Cronofy checks the calendars and makes the booking. In this demo, moving a meeting also uses Cronofy's API."),
        h("p", {}, "It's the entry point for AI agents, and it works with your own AI assistant. ", "Connect the MCP Server to the assistant in your app, using the AI model you choose. In this demo, that's Claude. ",
          link("https://docs.cronofy.com/developers/temporal-grid/mcp-server/", "See how the MCP Server works"))),
      h("div", { className: "options", role: "group", "aria-label": "How to try it" },
        option(false, "Ask in Claude", "No setup needed"), option(true, "Use it in the app", "Sign in to Claude once")),
      !chat.inApp
        ? h("div", { className: "stack" }, h("p", {}, "Go back to the Claude session that set up this app and type:"),
          copyable(isBooked(p) ? `Move ${first}'s ${what} to the next free morning` : `Tell me when I am free to ${{ hiring: `interview ${first}`, performance: `meet ${first} for a review`, absence: `meet ${first}` }[p.module]}, and create a scheduling link I can send them`),
          h("p", { className: "muted" }, isBooked(p) ? "Claude checks the new time with you before it books. This page then updates to match."
            : "Claude replies with the free times and a link. When a time is picked through the link, this page updates to match."))
        : !chat.access ? h("p", { className: "muted" }, "Checking your Claude sign-in...") : chat.access.ready ? assistantChat(p) : accessSteps(chat.access));
  };
  const dialog = popup("AI scheduling", body);
  dialog.addEventListener("close", () => { chat.redraw = null; });
  chat.inApp && !chat.access?.ready ? checkAccess() : chat.redraw();
}

// Guidance for the person trying the prototype, kept apart from the product's own screens.
const guide = (title, ...sections) => h("aside", { className: "guide", "aria-label": title },
  h("div", {}, h("h2", {}, title)), sections);

const seeMore = (p) => h("aside", { className: "guide", "aria-label": "See what else Cronofy can do" },
  h("div", {}, h("h2", {}, "See what else Cronofy can do")),
  h("div", {}, h("h3", {}, "AI scheduling"), h("small", {}, `Ask an AI assistant to book or move ${p.name.split(" ")[0]}'s ${{ hiring: "interview", performance: "review", absence: "meeting" }[p.module]} for you.`),
    h("div", {}, h("button", { className: "btn", onclick: () => openAi(p.id) }, "Try AI scheduling"))),
  p.module === "hiring" && !isBooked(p) && h("div", {}, h("h3", {}, "Embedded scheduling"),
    h("small", {}, "Add Cronofy's ready-made scheduling interface to your product, so you don't have to build your own."),
    h("div", {}, h("a", { className: "btn", href: `/embed/${p.id}` }, "See Cronofy Embed"))));

function record(p, scheduling, tips) {
  return [h("div", { className: "row" }, avatar(p, true), h("div", {},
      h("div", { className: "row name" }, h("h1", {}, p.name), p.module === "hiring" && h("span", { className: "pill" }, p.meeting ? meetingName(p) : "Screening")),
      h("p", { className: "muted" }, [p.role, p.location].filter(Boolean).join(" · ")))),
    personTabs(p),
    p.module === "oneToOne" ? oneToOnePage(p) : h("div", { className: "candidate" },
      h("div", { className: "stack work" }, h("div", { className: "noted" }, schedulingTip(p), scheduling), h("div", { className: "noted" }, transcriptTip(p), transcriptCard(p)), p.module === "hiring" && p.transcript && h("div", { className: "noted" }, scorecardTip(), scorecardCard(p)) || ""),
      h("div", { className: "stack record" }, progress(p), details(p)),
      tips)];
}

function personPage(id) {
  const p = state.people.find((x) => x.id === id);
  if (!p) return homePage();
  return [h("div", {}, h("button", { className: "btn link", onclick: () => go(homeOf(p)) }, `← ${MODULES[homeOf(p)]}`)), record(p, p.module !== "oneToOne" && schedulingCard(p), seeMore(p))].flat();
}

function setupForm() {
  const secret = (name) => h("input", { name, type: "password", autocomplete: "off", spellcheck: false });
  const region = h("select", { name: "region", required: true }, h("option", { value: "" }, "Choose one"),
    state.regions.map((r) => h("option", { value: r.id, selected: r.id === state.region }, `${r.name} (${r.site})`)));
  const form = h("form", { onsubmit: (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    run(async () => { await post("/api/setup", values); state.connected = true; go("home"); });
  } },
    h("label", {}, "Data center", region, h("small", {}, "Match this to the address of your Cronofy dashboard.")),
    h("label", {}, "Sandbox access token", secret("accessToken"), h("small", {}, state.connected ? "Paste a new one if the old one has expired. Leave blank to keep it."
      : "On the Hill Valley Futures page, under API authorization. Click Show, then use the copy icon to get all of it.")),
    h("label", {}, "Your email", h("input", { name: "email", type: "email", required: true, value: state.email }), h("small", {}, "This isn't a sign-up. Your email is only used to send you the test invites, because the people in this app are fictional. It's stored only on this computer, and Cronofy receives it when you book, to deliver the invite.")),
    state.connected && h("label", {}, "Client secret (optional)", secret("clientSecret"),
      h("small", {}, state.hasClientSecret ? "Saved. Leave blank to keep it." : "Only needed to send a notetaker to a real call. It's on your application's Overview page. Copy the client secret, not the client ID.")),
    h("div", {}, h("button", { className: "btn primary" }, state.connected ? "Save" : "Connect sandbox")));
  return h("section", { className: "card narrow" }, form, h("small", {}, "Everything here is saved in a private file on this computer and only sent to Cronofy."));
}

// A dashboard screenshot that opens larger when clicked.
const picture = (name, alt) => h("button", { type: "button", className: "shot", "aria-label": `Enlarge: ${alt}`, onclick: () => popup(alt, h("img", { src: `/guide/${name}.png`, alt })).classList.add("wide") }, h("img", { src: `/guide/${name}.png`, alt }));
// Remembers the setup step, so a reload doesn't send people back to the start.
const setupStep = {
  read: (last) => { try { return Math.min(Math.max(Number(sessionStorage.getItem("setupStep")) || 0, 0), last); } catch { return 0; } },
  save: (n) => { try { sessionStorage.setItem("setupStep", n); } catch { /* Private windows can refuse this. */ } },
};
function welcome() {
  const hiringOnly = state.config.modules.join() === "hiring";
  const shows = [
    ["Managed scheduling and rescheduling", "Book on someone's behalf, or let them pick a time themselves."],
    !hiringOnly && ["Calendar sync", "Meetings and leave stay up to date in your product and in people's calendars."],
    ["Meeting transcripts", "Turn each conversation into a transcript your own AI can use."],
    ["Scheduling with AI agents", "Let an AI assistant find times and book, through Cronofy's MCP Server."],
  ].filter(Boolean);
  const signUp = link("https://app.cronofy.com/sign_up/developer?utm_source=claude-code&utm_medium=skill&utm_campaign=live-prototype&utm_content=connect-guide", "create a developer account");
  const form = setupForm();
  const steps = [
    ["Create an application", ["New to Cronofy? First, ", signUp, ". Then click Create new app, and add a name and your homepage. Leave Internal Only Application unchecked."], "create-application"],
    ["Create a sandbox", "In your application, click Managed OUs, then Create sandbox.", "create-sandbox"],
    ["Copy the access token", "On the Hill Valley Futures page, find API authorization. Beside Access token, click Show, then the copy icon.", "access-token"],
    ["Connect your sandbox", "Paste in the access token to open the prototype."],
  ];
  const last = steps.length - 1;
  const panel = h("section", { className: "setup", "aria-label": "Get set up" });
  const show = (n, moved) => {
    setupStep.save(n);
    const [title, text, shot] = steps[n];
    const heading = h("h2", { tabIndex: -1 }, title);
    panel.replaceChildren(h("div", { className: "setup-inner" },
      h("div", { className: "row" }, h("ol", { className: "dots" }, steps.map(([name], k) => h("li", {}, h("button", { type: "button", className: k < n ? "done" : "", "aria-label": `Step ${k + 1}: ${name}`, "aria-current": k === n ? "step" : undefined, onclick: () => show(k, true) }, k < n ? icon("tick") : String(k + 1))))),
        n < last && h("button", { type: "button", className: "btn link", onclick: () => show(last, true) }, "I already have a token")),
      h("div", { className: "setup-text" }, h("p", { className: "muted" }, `Step ${n + 1} of ${steps.length}`), heading, h("p", {}, text)),
      shot ? picture(shot, title) : form,
      h("div", { className: "row ends" }, n > 0 ? h("button", { type: "button", className: "btn", onclick: () => show(n - 1, true) }, "Back") : h("span", {}),
        n < last && h("button", { type: "button", className: "btn primary", onclick: () => show(n + 1, true) }, "Next"))));
    if (moved) heading.focus();
  };
  show(setupStep.read(last));
  return h("div", { className: "welcome" },
    h("header", {}, h("img", { className: "cronofy", src: "/guide/cronofy-logo.svg", alt: "Cronofy" }),
      h("div", { className: "pitch" }, h("h1", {}, `See Cronofy working in ${hiringOnly ? "a hiring" : "an HR"} product`),
        h("p", { className: "lead" }, "This working prototype runs on your own Cronofy sandbox. Connect it to book real meetings with test people and calendars."),
        h("ul", { className: "shows", "aria-label": "What you'll see" }, shows.map(([title, text]) => h("li", {}, icon("tick"), h("div", {}, h("strong", {}, title), h("p", {}, text))))))),
    panel);
}

const refreshButton = () => refreshDemo(() => run(async () => {
  await post("/api/reset");
  times = autoLoaded = null; way = "book"; drawer = false;
  closedTips.clear();
  Object.assign(chat, { drafts: {}, problem: null });
  for (const id of Object.keys(drafts)) delete drafts[id];
  go("home");
}));

function render() {
  chat.redraw?.();
  const { config } = state;
  theme(config);
  if (embedId) return renderEmbed(state.people.find((p) => p.id === embedId));
  if (!state.connected) return $("app").replaceChildren(welcome());

  const [, route = "home", id] = location.hash.split("/");
  const pages = { home: homePage, hiring: hiringPage, performance: performancePage, absence: absencePage,
    person: () => personPage(id), settings: () => [heading("Settings", "Your Cronofy sandbox"), setupForm()] };
  const page = Object.hasOwn(pages, route) && (!MODULES[route] || has(route)) ? route : "home";
  const shown = page === "person" && state.people.find((p) => p.id === id);
  const current = shown ? homeOf(shown) : page;
  const nav = (key, text, push) => h("button", { className: push ? "push" : "", "aria-current": current === key ? "page" : undefined, onclick: () => go(key) }, icon(key), text);
  $("app").replaceChildren(
    h("header", { className: "top" },
      h("div", { className: "brand" }, h("span", { className: "logo" }, config.productName[0]), config.productName),
      refreshButton(),
      h("button", { className: "btn", "aria-expanded": String(drawer), onclick: () => { drawer = !drawer; render(); } }, "View API calls")),
    h("div", { className: "shell" },
      h("nav", { className: "rail", "aria-label": "Main" }, nav("home", "Home"), config.modules.map((m) => nav(m, MODULES[m])), nav("settings", "Settings", true)),
      h("main", {}, h("div", { className: "page" }, pages[page]()))),
    talkToCronofy(),
    drawer ? h("aside", { className: "drawer", "aria-label": "API calls" },
      h("div", { className: "row" }, h("h2", { className: "grow" }, "API calls to Cronofy"), h("button", { className: "btn", onclick: () => { drawer = false; render(); } }, "Close")),
      h("ul", { className: "log" }, state.activity.length
        ? state.activity.map((a) => h("li", {}, a.status >= 400 ? `Didn't work: ${a.label}` : a.label, h("code", {}, `${a.method} ${a.path} → ${a.status}`)))
        : h("li", {}, "Each API call appears here as you use the app."))) : "");
}

// A time may have been chosen on Cronofy's own page, so check when a waiting person is opened.
// Cronofy can report a booking as complete just before its time is available, so wait for both.
const isWaiting = ({ meeting: m }) => Boolean(m) && (m.status.startsWith("pending") ? !m.canMove : m.status === "complete" && !m.start);

async function checkWaiting() {
  const [, route, id] = location.hash.split("/");
  const p = (embedId || route === "person") && state.people.find((x) => x.id === (embedId || id));
  if (busy || embedOpen() || document.hidden || !p || !isWaiting(p)) return;
  try { await act(p.id, "refresh"); await load(); } catch { return; }
  if (!busy && !embedOpen() && isBooked(state.people.find((x) => x.id === p.id))) render();
}

addEventListener("hashchange", () => { document.querySelector("dialog.popup")?.close(); $("notice").textContent = ""; render(); scrollTo(0, 0); checkWaiting(); });

(async () => {
  await load();
  render();
  checkWaiting();
  setInterval(checkWaiting, 5000);
  // Picks up changes made by the agent, without redrawing while someone is typing.
  setInterval(async () => {
    if (busy || embedOpen() || !state.connected || location.hash === "#/settings" || /INPUT|SELECT/.test(document.activeElement?.tagName)) return;
    const seen = () => JSON.stringify([state.people, state.activity, state.config, state.leaveApproved]);
    const before = seen();
    try { await load(); } catch { return; }
    if (!busy && !embedOpen() && seen() !== before) render();
  }, 2000);
})();
