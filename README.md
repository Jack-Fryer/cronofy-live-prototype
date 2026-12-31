# Cronofy live prototype

Cronofy is the infrastructure that lets your product see, schedule and transcribe every conversation.

This is a working HR app with Cronofy built in, set up by Claude Code on your own machine.

![The prototype's Home page, with cards for Hiring, Performance and Absence](docs/home.png)

Book an interview, a performance review or a return-to-work meeting against live test calendars.
Move it, ask Claude to book one, and get a transcript from one of your own calls. You can also
see Cronofy's ready-made scheduling interface on a candidate's page. Then give the app your product's
name and color.

If your product only covers hiring, tell Claude and it will show just that.

The one-to-ones and leave requests are samples, because the sandbox's token can book meetings but can't
read or change other calendar events.

## Try it

You need [Claude Code](https://claude.com/claude-code) and [Node.js](https://nodejs.org) 18 or later.

**1. Install the prototype.** Run these in a terminal, one at a time:

```bash
claude plugin marketplace add Jack-Fryer/cronofy-live-prototype
```

```bash
claude plugin install live-prototype@cronofy-live-prototype
```

These add the prototype to Claude Code. The app runs only on your computer, and it only starts when you say
**start the Cronofy prototype**.

**2. Start Claude Code in a new folder.** This keeps the prototype separate from your own code.

```bash
mkdir cronofy-demo
cd cronofy-demo
claude
```

To come back to it later, run the last two lines again.

**3. Say "start the Cronofy prototype".** Claude asks what your product does,
starts the app and gives you a link to open in your browser.

**4. Connect your sandbox.** Claude and the app walk you through creating a free developer account and a
sandbox, then copying your access token into the app. The sandbox comes with test people and calendars,
so you don't need to connect your own.

![The setup screen, showing step 1 of 4 with an annotated screenshot of the Cronofy dashboard](docs/connect.png)

**5. Book your first meeting.** Open **Hiring**, click **Move to interview** on a candidate, create the
request and pick a time. The invite arrives in your inbox, and Claude shows you what to try next.

![The Hiring page, with three candidates ready to move to interview](docs/hiring.png)

## What it does with your details

- Your token goes into a form on your own machine, never into the chat.
- It's saved in a private file in the prototype's folder and sent only to Cronofy.
- The app talks only to Cronofy. Its AI assistant uses your own Claude account.
- The people in the app are fictional. Invitations go to your email address.
- Deleting the `cronofy-prototype` folder removes the app and everything it saved, including your
  token.
