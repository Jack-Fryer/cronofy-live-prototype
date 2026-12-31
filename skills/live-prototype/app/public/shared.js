// Helpers used by both pages.
const $ = (id) => document.getElementById(id);

// Builds elements from text, so nothing from the API is treated as HTML.
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key.startsWith("aria-")) value !== undefined && el.setAttribute(key, value);
    else el[key] = value;
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const TINTS = [["#e8f2ff", "#0b5cad"], ["#f1ecfe", "#5b3cc4"], ["#e6f4ea", "#127a4d"], ["#fff0e6", "#9a4a00"], ["#fdeaf1", "#a3245b"]];
function avatar(person, big) {
  const [background, color] = TINTS[[...(person.reviewId || person.id)].reduce((n, c) => n + c.charCodeAt(0), 0) % TINTS.length];
  return h("span", { className: `avatar${big ? " big" : ""}`, style: `background:${background};color:${color}`, "aria-hidden": "true" },
    person.name.split(" ").map((w) => w[0]).slice(0, 2).join(""));
}

const format = (options) => (value, timeZone) => new Intl.DateTimeFormat(undefined, { ...options, timeZone: timeZone || undefined }).format(new Date(value));
const when = format({ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
const dayName = format({ weekday: "long", month: "long", day: "numeric" });
const clock = format({ hour: "numeric", minute: "2-digit" });
const shortDay = format({ weekday: "short", day: "numeric" });
const monthDay = format({ month: "short", day: "numeric" });

const link = (url, text) => /^https:/.test(url || "") && h("a", { href: url, target: "_blank", rel: "noreferrer" }, text);

async function post(path, body = {}) {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw Object.assign(new Error(json.error), { status: res.status });
  return json;
}

function theme(config) {
  document.documentElement.style.setProperty("--accent", /^#[0-9a-f]{6}$/i.test(config.accentColor) ? config.accentColor : "#0866CC");
  document.title = config.productName;
}

const refreshIcon = () => {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  const path = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", "M20 11a8 8 0 10-2.3 6.7M20 4v7h-7");
  svg.append(path);
  return svg;
};

const refreshDemo = (reset) => h("button", { className: "refresh", onclick: () => {
  if (confirm("Refresh the demo? This clears every booking, transcript and API call shown here. You'll stay connected to Cronofy. Invitations already sent will stay in your calendar.")) reset();
} }, refreshIcon(), "Refresh demo");

// Stays at the bottom of the screen on every page.
const talkToCronofy = () => h("a", { className: "btn primary talk-button", target: "_blank", rel: "noreferrer",
  href: "https://www.cronofy.com/speak-to-an-expert?utm_source=claude-code&utm_medium=skill&utm_campaign=live-prototype&utm_content=app-button" }, "Talk to Cronofy");
