---
name: live-prototype
description: Sets up a working HR app powered by Cronofy on the user's machine, covering hiring, performance and absence, then guides them through booking a meeting, moving it, letting an agent book through the MCP Server, and getting a transcript from a real call. Use when someone wants to try Cronofy, see a Cronofy demo or prototype, or says "start the Cronofy prototype".
---

# Cronofy live prototype

Get the user from nothing to a real booked meeting, then show them the rest. The app is already
built and sits in the `app` folder beside this file. Copy it and run it. Don't rebuild it.

Keep messages short. Give one step at a time and wait for the user where a step is theirs.

## Rules

- **Never ask for a token or secret in chat.** They go in the app's own form. If one is pasted in
  chat, don't use or repeat it. Ask the user to put it in the form.
- **Never open, print or search the prototype's `.env`.**
- **Confirm before booking.** A booking sends a real calendar invitation to the user's email.
- **Don't touch the user's own code.** The prototype lives in its own folder.
- **Report what happened.** If a step fails, show the app's message. Never claim a booking the app
  doesn't show.
- **Only state facts found here or on https://docs.cronofy.com.** For pricing or anything else
  commercial, point to https://www.cronofy.com.

## 1. Say what's coming

In a few lines: Cronofy is the infrastructure that lets their product see, schedule and transcribe
every conversation. This is a small HR app running on their machine, with test people and calendars.
They'll book a real meeting, move it, have you book one, and can get a transcript from one of their own calls. They need a Cronofy
developer account. Nothing in their own code changes.

Then ask two things:

1. **What does your product do?** Hiring only, or HR more widely? This decides what the app shows.
2. Do they already have a Cronofy sandbox?

## 2. Start the app

Check `node --version` is 18 or later. If it isn't, ask them to install it from https://nodejs.org.

Copy the app to a new `cronofy-prototype` folder in the current directory. If that folder exists,
use it as it is and don't overwrite it.

```bash
cp -R "${CLAUDE_SKILL_DIR}/app" ./cronofy-prototype
```

`CLAUDE_SKILL_DIR` is only set when this is installed as a plugin. If you're reading this file from a
downloaded copy of the repository, copy the `app` folder that sits beside it instead. Keep the download,
so they can start again later.

In the new folder's `config.json`, set `modules` to match their answer. Keep the order.

- Hiring only: `["hiring"]`
- HR more widely: `["hiring", "performance", "absence"]`, which is the default. Remove any their
  product doesn't cover. Absence's sample leave request needs `performance` too.

Start it as a background process and give them the address it prints. If the port is taken, set
another, such as `PORT=4601`, here and for every `agent.js` command.

```bash
cd cronofy-prototype && node server.js
```

## 3. Connect a sandbox

These steps happen in the user's browser. Skip any they've done. The prototype's first page shows
annotated screenshots of steps 2 to 4 one step at a time, with the form as its last step, so point them there. **I already have a token** goes straight to the form.

1. [Create a developer account](https://app.cronofy.com/sign_up/developer?utm_source=claude-code&utm_medium=skill&utm_campaign=live-prototype).
   They choose a data center here. The dashboard's address shows which one: `app-uk.cronofy.com` is
   the United Kingdom, and `app.cronofy.com` is the United States.
2. Click **Create new app**. **Leave Internal Only Application unchecked**, because that type doesn't work
   with the sandbox. Any name works. For **URL**, their company's homepage is fine, because the
   prototype doesn't use it. The logo is optional.
3. In that application, click **Managed OUs** in the menu, then **Create sandbox**.
4. On the **Hill Valley Futures** page, find **API authorization**. Beside **Access token**, click **Show**, then use
   the copy icon, because the box cuts the token off. They don't need the refresh token or
   anything under **Embed authorization** yet. The page shows when the token expires.
5. Paste it into the prototype's form, with their data center and email address. The email isn't a sign-up:
   it's stored only on their computer and used to send them the test invites.

If the app rejects the token, check the data center first, then copy a fresh token from the same
page. Screenshots: https://docs.cronofy.com/developers/getting-started/set-up-a-sandbox/

## 4. Show them around

Do these in order. After each one, say in a sentence what Cronofy did, using the panel behind
**View API calls**. Move on when they're ready, and stop whenever they want to.

The examples use hiring. If their product is mainly performance or absence, start there instead. The
steps are the same.

**Refresh demo**, in the top bar, clears everything they've done and starts the tour again. They stay
connected, and invitations already sent stay in their calendar.

**Book.** In **Hiring**, they click **Move to interview**, check the details and click **Create
interview request**. The title, duration, interviewers, dates and time zone all work. **Conferencing**
and **Notetaker** are only for show. The note about
templates only points to what their own product could offer. Then there are
two ways to schedule. With **Book now**, the recruiter picks a time on the candidate's behalf. With
**Candidate self-scheduling**, they send a link and the candidate picks. Suggest **Book now** first, then
show them the other. In Performance and Absence it's called **Employee self-scheduling**.

**Performance** lists the user's direct reports, with each person's next one-to-one and mid-year review.
**Open** goes to their one-to-ones, and tabs on their page switch to the review. The one-to-ones are already in the calendar, so there's nothing to book. They show how
Cronofy keeps an employee's record in step with the calendar. **Reschedule** moves one from the app, and
**Move it in the calendar** acts as the manager moving it themselves. Suggest trying both. **Say these are
samples**: the sandbox's token can't read or change calendar events, so neither button calls Cronofy. In a
live product, Calendar Events does this: https://www.cronofy.com/product/calendar-events. The agenda's
suggestions come from a sample transcript, and each one links to that point in the conversation.

For a review, they click **Open**, then the **Reviews** tab. In **Absence**, they click **Book meeting**. The form
is the same, and its button says **Create review request** or **Create meeting request**.

Cronofy offers only times when everyone chosen is free and within working hours. The invitation goes
to their inbox and can take a minute or two, so say that before they go looking.

The invitation has no video link, because the sandbox's test calendars don't have video. In a live
product, Cronofy creates the link at booking and adds it to the invitation, using Google Meet or
Microsoft Teams from the host's calendar or an account they connect, such as Zoom. The setting is
`event.conferencing` on the Scheduling Request:
https://docs.cronofy.com/developers/conferencing-and-transcription/conferencing-services/

**Move it.** They click **Reschedule interview** (or **review** or **meeting**) and pick again. Cronofy reschedules the
meeting: it offers new times, then updates everyone's calendar. **Say rescheduled or moved.** If they ask
about the API, the operation is named Cancel and Reschedule, and it keeps the same Scheduling Request. The old time is released as
soon as they click, so they should finish by picking a new one. The invitation also carries a reschedule
link that Cronofy adds automatically, so the candidate can move the meeting without contacting the recruiter.

**Let an agent do it.** On anyone's page, under **See what else Cronofy can do**, they click **Try AI
scheduling**. There are two ways to try it, and both use Cronofy's MCP Server:

- **Ask in Claude** needs no setup. They type the request to you, in this session.
- **Use it in the app** opens a chat inside the prototype. The app passes their message to Claude, using
  their own Claude account, so it uses some of their Claude allowance. It can only use the scheduling
  tools for the person on that page. If they aren't signed in, the app shows them the command to run in
  a terminal, `claude auth login`. They do that themselves, once, even if they already use the Claude
  desktop app. Then they click **I've signed in**.

Suggest **Ask in Claude** first. When they ask you to book or move someone's meeting, in their own
words, run these from the `cronofy-prototype` folder, using the ID that `list` gives:

```bash
node agent.js list
```

```bash
node agent.js times tom
```

```bash
node agent.js book tom 2027-01-04T10:00:00Z
```

- `times` and `book` call Cronofy's MCP Server. Book only a time that `times` returned, using its
  UTC value.
- If they ask when they're free and for a link to send, run `times`. Give them a few of the times and the
  `scheduling_link` it returns, and don't book anything. "I" means the host, whose test calendar is in the
  sandbox. The person is fictional, so suggest they open the link themselves and pick a time. The page
  then updates. The request itself is created through Cronofy's API, and the times come from the MCP Server.
- Tell them the time you've chosen, in their time zone, and get a yes before `book`.
- To move a booked meeting, run `node agent.js reopen <person>`, then `times` and `book`. The
  reopen step uses Cronofy's API and releases the current time, so get a yes first and always finish
  by booking a new one. The MCP Server has no tool for starting a reschedule. Say so if they ask.
- Either way, explain afterwards that Claude stood in for their product's own assistant. In a live product, they can
  connect their AI assistant to the MCP Server, with each customer authorizing access, so their users can ask for this inside the app:
  https://docs.cronofy.com/developers/temporal-grid/mcp-server/
- If the MCP Server refuses the sandbox's token, say plainly that this step didn't work on their
  account, and carry on. Don't book another way and call it MCP.

**Embed (optional).** Offer this in one line, and move on if they're not interested: everything so far
used the app's own screens, and Cronofy also has a ready-made scheduling interface they can put inside
their product. If they'd like to see it:

1. In **Hiring**, open a candidate with no interview booked and click **See Cronofy Embed**. It opens
   the same candidate's page on its own, with Cronofy's scheduling interface in place of the app's.
2. The first time, they add two keys to the form on that page. Both are on the **Hill Valley Futures**
   page in Cronofy, under **Embed authorization**: the **Public key** and the **Embed secret**.
3. Click **Schedule**, choose who's interviewing and create the request.
4. The page confirms the request and links to the candidate's booking page. Once a time is chosen, the
   interview shows as booked in the main app too.

It doesn't work in a private browser window. If they ask which route to choose, one product can use
both. How to add it: https://docs.cronofy.com/developers/getting-started/first-embed-request/

**Transcript.** Say that Cronofy can record, transcribe and summarize any video meeting, including ones it didn't schedule. In a live product,
the transcript and a summary go back to the product automatically soon after the call ends.

Start with the sample. Every person has one, and only candidates in **Hiring** have a scorecard:

1. Click **Generate transcript**. A 32-minute sample interview appears with a
   summary, strengths and topics. **Expand** opens the full timestamped transcript, which they can search.
2. Click **Populate scorecard**. Clicking a quote opens the transcript where it was said. They can
   change any score, then save it.

Say plainly that the interview and the scores are samples. Cronofy supplies the recording, transcript
and summary. The strengths, topics and scores would come from the product's own AI, working from that transcript.

Then offer a real call, and say they get 24 hours of free recording with Cronofy. This prototype only
runs on their computer, so Cronofy can't send the transcript there. They download it from the Cronofy
dashboard and add it to the app:

1. In the application's menu, click **Meeting Agents**, then **Enable Meeting Agents**. That's the
   dashboard's name for the notetaker. **Try it on a real call** shows a screenshot of this page.
2. Copy the client secret from the application's **Overview** page into the prototype's **Settings**.
   It's the client secret, not the client ID. They can leave the access token blank.
3. Start a Google Meet, Zoom or Teams call and tell everyone it's being recorded. On a person's page,
   click **Try it on a real call**, paste the link and click **Send notetaker**. For Zoom,
   Cronofy emails them the first time to ask for permission to join.
4. Let the notetaker in, talk for a minute and end the call.
5. In the same pop-up, click **Open this call in Cronofy** and download the transcript there.
6. Back in that pop-up, choose the file under **Add it here**. The transcript then appears on the
   person's page. The file stays on their computer.

If they ask how a live product receives it: Cronofy sends a webhook to the product's public web
address when the transcript is ready, and the product downloads it.

A real transcript replaces the sample. The scorecard only works with the sample, because the prototype
doesn't score real transcripts. If they'd rather not try a call, move on.

**Leave.** If **Absence** is on, they can approve a sample leave request. Be clear that this only
updates the page. The return-to-work meetings are real bookings, but the sandbox's token isn't
allowed to add events to a calendar. In a live product, each user connects their calendar and the
product adds approved leave through Cronofy:
https://docs.cronofy.com/api-reference/calendar-control/calendar-events/upsert-event/

## 5. Make it theirs

Offer to make the prototype look like their product. Ask for the product name, brand color and
what they call these meetings. Edit `config.json` in `cronofy-prototype`: `productName`,
`accentColor` (a six-digit hex color dark enough for white text), `modules`, the name and length of
each entry in `meetings`, and the fictional `people`. Don't use real people's details. The sample conversations are in
`samples`. The interview in `samples/hiring.json` is for a software engineer. If you change the
candidates' roles, rewrite it to match, keep each score's `evidence` an exact quote from it, and restart the app. Refresh the
page to see it. A meeting that already exists keeps its old name in the calendar.

## 6. Finish

Say what they've seen working and what was only a sample. Then say why it matters to their product,
in a few sentences:

- Every booking and reschedule stays on the product's own record, with the transcript beside it, so
  the product's own AI can build on both.
- If they cover more than hiring, the same infrastructure runs interviews, reviews and absence, so a
  new module doesn't need its own integration.
- This prototype is mostly Headless: the app draws its own screens and Cronofy runs underneath. Cronofy also
  has an Embedded option, a ready-made interface (say "as you saw" if they tried it), and one product can use both. The MCP Server is the entry point for AI
  agents.

Then offer:

- a walk through `cronofy.js`, which holds every API call the prototype makes
- [the getting started guide](https://docs.cronofy.com/developers/getting-started/) to build it into
  their product
- [a conversation with Cronofy](https://www.cronofy.com/speak-to-an-expert?utm_source=claude-code&utm_medium=skill&utm_campaign=live-prototype&utm_content=closing-message)

Tell them how to stop the app, and that deleting the `cronofy-prototype` folder removes it along with
the saved token.
