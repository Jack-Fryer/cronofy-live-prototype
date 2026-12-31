// The standalone page: the same candidate record, with Cronofy Embed doing the scheduling.
let embed = null, changingKeys = false;

async function loadEmbed() {
  const res = await fetch(`/api/embed/${embedId}`);
  embed = await res.json();
}

function keysForm() {
  const field = (name, type) => h("input", { name, type, autocomplete: "off", spellcheck: false, required: true });
  const form = h("form", { onsubmit: (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    $("notice").textContent = "";
    // Not run(), so a mistake keeps what they typed.
    post("/api/embed-keys", values).then(loadEmbed).then(() => { changingKeys = false; render(); }, (error) => { $("notice").textContent = error.message; });
  } },
    h("p", {}, "Embed needs two keys from your sandbox. They're on the Hill Valley Futures page in Cronofy, under Embed authorization."),
    h("label", {}, "Public key", field("key", "text"), h("small", {}, "Starts with EMB_")),
    h("label", {}, "Embed secret", field("secret", "password"), h("small", {}, "Starts with ESK_. Saved in a private file on this computer.")),
    h("div", {}, h("button", { className: "btn primary" }, "Save and continue")));
  return form;
}

function embedButton(p) {
  const { name, minutes } = state.config.meetings[p.module];
  const button = document.createElement("cronofy-scheduler-button");
  const attributes = {
    "embed-token": embed.token, "correlation-id": `${p.id}-${Date.now()}`,
    "recipient-email": state.email, "recipient-name": p.name,
    "event-summary": `${name}: ${p.name}`, "event-duration-minutes": minutes,
  };
  for (const [key, value] of Object.entries(attributes)) button.setAttribute(key, value);
  button.addEventListener("cronofyschedulerrequestcreated", (e) => run(async () => {
    await act(p.id, "embedCreated", { requestId: e.detail?.scheduling_request?.scheduling_request_id });
  }));
  button.addEventListener("cronofyschedulererror", () => {
    $("notice").textContent = "Cronofy Embed couldn't start. Check your internet connection, and that both keys come from the same Hill Valley Futures page.";
  });
  return button;
}

function embedCard(p) {
  const first = p.name.split(" ")[0];
  const m = p.meeting;
  const content = () => {
    if (isBooked(p)) {
      return [h("div", { className: "booked" }, h("strong", {}, "Interview booked"), h("p", {}, m.start ? when(m.start, zoneOf(p)) : "Getting the time from Cronofy")),
        h("p", { className: "muted" }, "Your app and Cronofy now share the same booking. You can move it from the main app.")];
    }
    if (m?.viaEmbed && m.status.startsWith("pending")) {
      return [h("div", { className: "booked" }, h("strong", {}, "Interview request created"), h("p", {}, `It's saved to ${first}'s page, ready to send.`)),
        h("p", {}, `Your product would now send ${first} a link to choose a time. This page updates once a time is picked.`),
        h("div", {}, h("a", { className: "btn primary", href: m.link, target: "_blank", rel: "noreferrer" }, "Open link and pick a time"))];
    }
    if (!embed) return h("p", { className: "muted" }, "Loading Cronofy Embed");
    if (!embed.token || changingKeys) return keysForm();
    return [recipientField(p), h("p", {}, `Choose who's interviewing and when. ${first}'s details are already filled in.`), h("div", {}, embedButton(p))];
  };
  return h("section", { className: "card" }, h("div", { className: "row" }, h("h2", { className: "grow" }, isBooked(p) || m?.viaEmbed ? meetingName(p) : "Schedule interview"), status(p)), content());
}

function renderEmbed(p) {
  if (!state.connected || !p) return location.replace("/");
  $("app").replaceChildren(
    h("header", { className: "top" },
      h("div", { className: "brand" }, h("span", { className: "logo" }, state.config.productName[0]), state.config.productName),
      h("a", { href: `/#/person/${p.id}` }, "Back to the main app"), refreshButton()),
    h("main", {}, h("div", { className: "page" }, record(p, embedCard(p), guide("About Cronofy Embed",
      h("div", {}, h("h3", {}, "What's different here"),
        h("small", {}, "The Schedule button opens Cronofy's ready-made scheduling interface, running inside your product. You choose where the button goes, and Cronofy looks after the rest."),
        h("small", {}, link("https://docs.cronofy.com/developers/getting-started/first-embed-request/", "See how to add it"))),
      embed?.token && !isBooked(p) && h("div", {}, h("h3", {}, "Your Embed keys"),
        h("small", {}, "These connect the button to your sandbox."),
        h("div", {}, h("button", { className: "btn", onclick: () => { changingKeys = true; render(); } }, "Change keys"))))))),
    talkToCronofy());
  if (!embed) loadEmbed().then(render, () => { $("notice").textContent = "Cronofy Embed couldn't load. Refresh the page to try again."; });
}

// Embed tokens last an hour, so replace the button's token before it runs out.
async function renewToken() {
  const button = document.querySelector("cronofy-scheduler-button");
  if (!button || button.open) return;
  try { await loadEmbed(); } catch { return; }
  if (embed.token) button.setAttribute("embed-token", embed.token);
}
setInterval(renewToken, 10 * 60 * 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) renewToken(); });
