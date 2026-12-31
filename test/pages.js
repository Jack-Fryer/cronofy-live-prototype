// Draws every page with a small stand-in for the browser, so a page that can't open fails the tests.
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
class El {
  constructor(tag) { this.tagName = tag; this.kids = []; this.style = { setProperty() {} }; this.dataset = {}; this.classList = { add() {}, remove() {}, toggle() {} }; }
  append(...c) { this.kids.push(...c); }
  replaceChildren(...c) { this.kids = c; }
  addEventListener() {} setAttribute() {} removeAttribute() {} focus() {} remove() {} showModal() {} close() {} scrollIntoView() {} select() {}
  querySelector() { return null; } querySelectorAll() { return []; }
  set textContent(v) { this.kids = [v]; }
  get textContent() { return this.kids.map((c) => (c instanceof El ? c.textContent : String(c))).join(" "); }
}
module.exports = async (pub, state) => {
  const app = new El("div"), errors = [];
  const context = vm.createContext({ console, URL, URLSearchParams, Intl, Date, JSON, setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, queueMicrotask() {}, addEventListener() {}, scrollTo() {}, confirm: () => false,
    navigator: {}, location: { hash: "#/", pathname: "/", href: "http://localhost/" }, fetch: async () => ({ ok: true, status: 200, json: async () => structuredClone(state) }),
    document: { createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), getElementById: (id) => (id === "app" ? app : new El("div")), querySelector: () => null, querySelectorAll: () => [], documentElement: new El("html"), body: new El("body"), addEventListener() {} } });
  for (const f of ["shared.js", "app.js"]) vm.runInContext(fs.readFileSync(path.join(pub, f), "utf8"), context, { filename: f });
  await new Promise((r) => setImmediate(() => setImmediate(r)));
  const meetings = { none: null, ...Object.fromEntries(["pending", "pending_rescheduling", "complete", "cancelled"].map((status) => [status,
    { status, link: "https://app.cronofy.com/rts/x", start: status === "complete" ? "2027-01-04T09:00:00Z" : null, canMove: status === "complete", details: { title: "T", minutes: 30, days: 14, interviewers: ["doc"], timeZone: null } }])) };
  let drawn = 0;
  for (const [name, meeting] of Object.entries(meetings)) for (const approved of [false, true]) {
    context.testMeeting = meeting; context.testApproved = approved;
    vm.runInContext("state.connected = true; state.leaveApproved = testApproved; state.people.forEach((p) => { p.meeting = testMeeting; })", context);
    for (const page of ["home", "hiring", "performance", "absence", "settings", ...state.people.map((p) => `person/${p.id}`)]) {
      context.location.hash = `#/${page}`; app.kids = [];
      try { vm.runInContext("render()", context); if (app.textContent.length < 100) throw new Error("nothing was drawn"); drawn++; } catch (e) { errors.push(`${page} (${name}): ${e.message}`); }
    }
  }
  vm.runInContext("state.connected = false", context); app.kids = [];
  try { vm.runInContext("render()", context); if (!app.textContent.includes("Step 1 of 4")) throw new Error("no guide"); } catch (e) { errors.push(`connect screen: ${e.message}`); }
  return { errors, drawn, expected: 10 * (5 + state.people.length) };
};
