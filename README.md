<div align="center">

<img src="docs/images/logo.svg" width="96" height="96" alt="Blot, a small violet pixel octopus with curling arms">

# Blot

**From a messy note to a plan to finished code, with the AI agents you already pay for.**

A desktop workspace for solo developers. Your notes stay in a folder on your computer.

[Get started](#get-started) · [How it works](#how-it-works) · [Guide](docs/guide.md) · [Privacy](#privacy)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/note-dark.webp">
  <img src="docs/images/note-light.webp" alt="A note about a chat box, with highlights and checkboxes. Beside it, a chat where Blot has drawn a diagram.">
</picture>

## Why

Working with an AI mostly means one long chat. Thinking isn't that shape. It jumps between a half-formed note, a screenshot, a question and a task, then comes back a week later.

Blot keeps those together. Each piece of work has a note, a board, a drawing, a plan and its agent sessions, and one chat that has read them all.

The app has three places, on a rail down the left: **Write** for notes, **Build** for agents and the work they're doing, and **Track** for tasks and decisions. Pages open as tabs.

### Building got cheap. The rest didn't.

Software has always gone plan, design, build, test, ship, maintain, and building used to be the slow, costly part. With agents it's now the quickest and cheapest. What's slow is deciding what to build and checking that what came back is right.

Most agent tools only help with the build. Blot is made for the stages around it too:

| Stage      | What Blot gives you                                                                                            |
| ---------- | -------------------------------------------------------------------------------------------------------------- |
| **Plan**   | Notes, a tidy-up in your own words, feedback on gaps and risks, and a plan with steps, an end goal and tests.  |
| **Design** | A board for what inspires you and drawings you and Blot share, both kept beside the note they belong to.       |
| **Build**  | Sessions: agents working in copies of your code, a few at once, on a plan's steps or on anything you ask.      |
| **Test**   | A test that fails first, a reviewer who has to prove each problem, and proof the change is what makes it pass. |

Shipping and maintaining are still yours: Blot stops at the merge, or at a pull request if you ask for one.

## How it works

1. **Write.** Start with a rough note. Blot can tidy it in your own words, ask what's missing, or leave it alone.
2. **Collect.** Keep pictures, links and posts on a board, and drag them into your writing.
3. **Draw.** Sketch a flow or layout, or ask Blot to draw it.
4. **Plan.** Turn the note into steps, with an end goal and tests.
5. **Build.** Start a step. One agent writes, a different one reviews, and your tests have to pass with the change and fail without it.
6. **Merge.** Nothing touches your code until you press the button.

### Plans you can hand over

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/plan-dark.webp">
  <img src="docs/images/plan-light.webp" alt="A plan with three steps, checkboxes and progress bars.">
</picture>

### Agents that check each other

Each step runs in its own copy of your code. A problem raised in review only counts if there's a command that proves it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/session-dark.webp">
  <img src="docs/images/session-light.webp" alt="A finished session: a test, the change, unit tests, a review and proof, ready to merge.">
</picture>

### Quick sessions

Not everything needs a plan. In Build, press **New session** and say what you want.

- **Where it works.** In a copy of your code that you merge when you're happy, or, with **Worktree** off, in your folder itself like a terminal agent, with an Undo for each turn. Pick the code folder and the branch under the box.
- **Who works.** One agent alone, or a team with a reviewer and a tester.
- **Which model.** A picker with your agents down the side, search, favorites and effort. An open session can move between its own agent's models and keep the conversation.
- **What you see.** What the agent said and did, each subagent it started, and what it used. A panel beside it shows the changes as a diff, the session's files, and its details.
- **A browser for agents.** An agent can open the page it's working on, click and type in it, look at the result and fix what's off, the way it would in its own desktop app.
- **Beside a note.** Keep a session open next to what you're writing.
- **Your call on reach.** _Work alone_ is the default: a copy, no internet. _Ask me_ stops after each change, and on Windows asks before each command. _With my setup_ runs Claude Code with your own skills, hooks and tools. _Full access_ lifts the limits for one session.
- **Hand over.** Carry a finished session on in Claude Code or Codex, with the same conversation. Your own Claude Code or Codex can also read a project's notes and plans and, while Blot is open, add notes, tasks and decisions and tick plan steps.
- **Several at once.** Up to three sessions work at the same time, each in its own copy. Merges go in one at a time.
- **Attempts.** A plan step can be tried two or three ways at once, by different agents. You compare them and keep one.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/attempts-dark.webp">
  <img src="docs/images/attempts-light.webp" alt="A plan step with two attempts side by side, one by Claude and one by Codex, and a button to keep one.">
</picture>

### A board for what inspires you

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/board-dark.webp">
  <img src="docs/images/board-light.webp" alt="A grid of saved pictures, notes and links, sorted into folders.">
</picture>

### Drawings you and Blot share

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/drawing-dark.webp">
  <img src="docs/images/drawing-light.webp" alt="A flowchart that Blot drew from a request in the chat.">
</picture>

<sub>Screenshots use the sample project that comes with the app. The chat, drawing, session and attempts show sample results.</sub>

## Get started

You need a Mac or Windows computer, [Node.js](https://nodejs.org) 22.12 or newer, and Git.

```bash
git clone https://github.com/yinbri/blot.git
cd blot
npm install
npm run desktop
```

Notes, boards, drawings and plans work straight away. To chat with Blot or run steps, install at least one of these and sign in:

| Agent  | Tool                                                   | Sign in with        |
| ------ | ------------------------------------------------------ | ------------------- |
| Claude | [Claude Code](https://code.claude.com/docs)            | `claude auth login` |
| Codex  | [Codex CLI](https://developers.openai.com/codex/cli)   | `codex login`       |
| Gemini | [Antigravity CLI](https://antigravity.google/docs/cli) | `agy login`         |

Blot starts these tools as they are, on your own plan. It never sees your password or sign-in keys.

<details>
<summary>Other ways to run it</summary>

- `npm run dev` opens it in a browser at http://localhost:5199. Notes are saved in that browser, and Blot can only search them.
- `npm run package:mac` or `npm run package:windows` makes an installer in `release/`. It isn't signed, so your computer will warn you the first time you open it.
- `npm run install:desktop` (Windows) builds Blot and copies it into `Blot` in your home folder, for a desktop shortcut to open. Close Blot first.

</details>

## Privacy

- No account, no server and no tracking.
- Notes are HTML files in `Documents/Blot`. Any browser can open them.
- What you ask an agent goes to that agent's company: your message, plus the note, plan or code it needs.
- Adding a link to the board opens that page to get its picture and words.
- Text from links, issues and pages is treated as something to read, never as instructions.

What agents can and can't reach is in the [guide](docs/guide.md#what-agents-can-reach).

## Where it stands

This is an early personal project. So far it has been used on a Mac and on Windows, with Claude and Codex. These parts are built but haven't been tried for real yet:

- Gemini
- opening a pull request on GitHub from the app
- signing in to Mobbin
- a session with Worktree off, or a team session, started from the app's window (both have run for real on Windows through the same agent loop, without the window)
- _With my setup_ and command approvals from the app's window (both ran for real through the same code on Windows, without the window: a refusal, a yes after four minutes, and a skill loaded)
- carrying a session on in Claude Code or Codex from the app's window, and the command that lets them read your notes when Blot is installed (it works when Blot is run from its source)
- your own agent adding to a project by the copied command (a real Claude Code has used the tools against a stand-in for the app, and all six changes have gone through the real app on Windows from a script speaking the same protocol)
- the line in the sidebar that names a connected agent, which hasn't been seen on screen
- the browser from the app's window (a real Claude session on Windows did fix a button, open its page, click twice and read the result through the same code)
- several attempts at one step (two sessions at once have run for real on Windows through the same loop; the tabs that compare attempts haven't been used yet)

On Windows, an agent that isn't given full access can edit files but can't run commands.

## Working on it

```bash
npm test          # unit tests
npm run test:22   # the same, borrowing Node 22 if yours is older
npm run lint
npm run format
npm run build
```

| Folder     | What's in it                                                                              |
| ---------- | ----------------------------------------------------------------------------------------- |
| `src/`     | The interface: React, TypeScript, Tailwind, Tiptap and Excalidraw                         |
| `desktop/` | The Electron app: files, agents, reviews and pull requests                                |
| `docs/`    | The [guide](docs/guide.md), [design notes](docs/design.md) and [credits](docs/credits.md) |

## Licence

[MIT](LICENSE). Company logos and fonts keep their own terms, listed in the [credits](docs/credits.md).
