# Cronofy live prototype

Cronofy is the infrastructure that lets your product see, schedule and transcribe every conversation.

This is a working prototype showing what Cronofy's infrastructure can power inside an HR product.

![The prototype's Home page, with cards for Hiring, Performance and Absence](docs/home.png)

Book an interview, a performance review or a return-to-work meeting against live test calendars.
Move it, ask Claude to book one, and get a transcript from one of your own calls. You can also
see Cronofy's ready-made scheduling interface on a candidate's page. Then give the app your product's
name and color.

If your product only covers hiring, tell Claude and it will show just that.

The one-to-ones and leave requests are samples, because the sandbox's token can book meetings but can't
read or change other calendar events.

## Try it

You need [Claude Code](https://claude.com/claude-code), in the Claude desktop app or a terminal, and
[Node.js](https://nodejs.org) 18 or later. The normal Claude chat can't run it.

Once you have both, setup takes no longer than five minutes.

### Step 1: Open Claude Code in a new, empty folder

This keeps the prototype separate from your own code.

### Step 2: Set up the prototype

Paste this into Claude Code:

```text
Set up the Cronofy prototype from https://github.com/Jack-Fryer/cronofy-live-prototype and walk me through it.
```

Claude downloads the prototype and asks what your product does. Approve the steps it asks about. The app
runs only on your computer.

### Step 3: Open the app

Claude starts it and gives you a link to open in your browser.

### Step 4: Connect your sandbox

Claude and the app walk you through creating a free developer account and a
sandbox, then copying your access token into the app. The sandbox comes with test people and calendars,
so you don't need to connect your own.

![The setup screen, showing step 1 of 4 with an annotated screenshot of the Cronofy dashboard](docs/connect.png)

### Step 5: Book your first meeting

Open **Hiring**, click **Move to interview** on a candidate, create the
request and pick a time. The invite arrives in your inbox, and Claude shows you what to try next.

![The Hiring page, with three candidates ready to move to interview](docs/hiring.png)

### Come back to it later

Open Claude Code in the same folder and say **start the Cronofy prototype**.

## Prefer to install it as a plugin?

Run these in a terminal, one at a time:

```bash
claude plugin marketplace add Jack-Fryer/cronofy-live-prototype
```

```bash
claude plugin install live-prototype@cronofy-live-prototype
```

These add the prototype to Claude Code, and nothing starts yet. Open Claude Code in a new, empty folder
and say **start the Cronofy prototype**.

## What it does with your details

- Your token goes into a form on your own machine, never into the chat.
- It's saved in a private file in the prototype's folder and sent only to Cronofy.
- The app talks only to Cronofy. Its AI assistant uses your own Claude account.
- The people in the app are fictional. Invitations go to your email address.
- Deleting the `cronofy-prototype` folder removes the app and everything it saved, including your
  token.

## Instructions for Claude

If someone gives you this repository's address and asks you to set it up, download it with `git clone` into
the current folder, or as a ZIP if they don't have Git. Then read `skills/live-prototype/SKILL.md` and follow
it from the start. They don't need to install the plugin.
