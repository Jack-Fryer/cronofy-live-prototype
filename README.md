# Cronofy live prototype

Cronofy is the infrastructure that lets your product see, schedule and transcribe every conversation.

This is a working HR app with Cronofy built in, set up by Claude Code on your own machine.

Book an interview, a performance review or a return-to-work meeting against live test calendars.
Move it, ask Claude to book one, and get a transcript from one of your own calls. You can also
see Cronofy's ready-made scheduling interface on a candidate's page. Then give the app your product's
name and color.

If your product only covers hiring, tell Claude and it will show just that.

Leave approval is a sample, because the sandbox's token can book meetings but
can't add leave to a calendar.

## Try it

You need Claude Code and Node.js 18 or later. In a terminal:

```bash
claude plugin marketplace add Jack-Fryer/cronofy-live-prototype
```

```bash
claude plugin install live-prototype@cronofy-live-prototype
```

Then start Claude Code in any folder and say **start the Cronofy prototype**.

Claude guides you through creating a developer account and a sandbox with test people and
calendars. You don't need to connect your own calendar.

## What it does with your details

- Your token goes into a form on your own machine, never into the chat.
- It's saved in a private file in the prototype's folder and sent only to Cronofy.
- The people in the app are fictional. Invitations go to your email address.
- Deleting the `cronofy-prototype` folder removes the app and everything it saved, including your
  token.
