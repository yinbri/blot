<div align="center">

<img src="docs/images/logo.svg" width="96" height="96" alt="Blot, a small violet pixel octopus with curling arms">

# Blot

**Notes, boards and drawings for what you're building, with a chat that has read them.**

A desktop workspace for solo developers. Your notes stay in a folder on your computer.

[Get started](#get-started) · [How it works](#how-it-works) · [Guide](docs/guide.md) · [Privacy](#privacy)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/note-dark.webp">
  <img src="docs/images/note-light.webp" alt="A note about a chat box, with highlights and checkboxes. Beside it, a chat where Blot has drawn a diagram.">
</picture>

## Why

Working with an AI mostly means one long chat. Thinking isn't that shape. It jumps between a half-formed note, a screenshot, a question and a task, then comes back a week later.

Blot keeps those together. Each piece of work has a note, a board and a drawing, and one chat that has read them all.

The app has three places, on a rail down the left: **Write** for notes, **Track** for tasks, and **Inspiration** for everything you've saved. Pages open as tabs.

### Building got cheap. The rest didn't.

With coding agents, building is now the quickest and cheapest part of making software. What's slow is deciding what to build and how it should look, and a long chat loses track of that.

Blot is for that part. You think in notes, keep what inspires you on a board, draw how things fit together, and track what's left. The building is left to the coding agent you already use, which can [read a project's notes](docs/guide.md#your-own-agent-can-read-and-add-to-your-notes).

An earlier version of Blot also wrote plans and ran agents on them, with reviews and merges. That version is kept on the `with-build` branch.

## How it works

1. **Write.** Start with a rough note. Blot can tidy it in your own words, ask what's missing, or leave it alone.
2. **Collect.** Keep pictures, links and posts on a board, and drag them into your writing.
3. **Draw.** Sketch a flow or layout, or ask Blot to draw it.
4. **Track.** Turn a sentence into a task. Tasks are tickets with a number, shown as a list or a board.
5. **Hand over.** Your own Claude Code or Codex can read the project's notes, board and tasks, and add to them while Blot is open.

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

<sub>Screenshots use the sample project that comes with the app. The chat and drawing show sample results, and the first picture was taken before plans and agent sessions were taken out.</sub>

## Get started

You need a Mac or Windows computer, [Node.js](https://nodejs.org) 22.12 or newer, and Git.

```bash
git clone https://github.com/yinbri/blot.git
cd blot
npm install
npm run desktop
```

Notes, boards, drawings and tasks work straight away. To chat with Blot, install at least one of these and sign in:

| Agent  | Tool                                                 | Sign in with        |
| ------ | ---------------------------------------------------- | ------------------- |
| Claude | [Claude Code](https://code.claude.com/docs)          | `claude auth login` |
| Codex  | [Codex CLI](https://developers.openai.com/codex/cli) | `codex login`       |

Blot starts these tools as they are, on your own plan. It never sees your password or sign-in keys.

<details>
<summary>Other ways to run it</summary>

- `npm run dev` opens it in a browser at http://localhost:5199. Notes are saved in that browser, and Blot can only search them.
- `npm run package:mac` or `npm run package:windows` makes an installer in `release/`. It isn't signed, so your computer will warn you the first time you open it.
- `npm run install:desktop` (Windows) builds Blot and copies it into `Blot` in your home folder, for a desktop shortcut to open. Close Blot first.

</details>

## Privacy

- No account, no server and no tracking.
- Notes are HTML files in `Documents/Blot`, or markdown files if you choose. Any browser or editor can open them.
- Blot's own browser keeps the sign-ins you make in it on this computer. No agent can reach it.
- What you ask an agent goes to that agent's company: your message, plus the note it is about.
- Adding a link to the board opens that page to get its picture and words.
- Text from links, issues and pages is treated as something to read, never as instructions.

What Blot is given is in the [guide](docs/guide.md#help-with-a-note).

## Where it stands

This is an early personal project. So far it has been used on a Mac and on Windows, with Claude and Codex. These parts are built but haven't been tried for real yet:

- signing in to Mobbin
- the command that lets Claude Code or Codex read your notes when Blot is installed (it works when Blot is run from its source)
- your own agent adding to a project by the copied command (a real Claude Code has used the tools against a stand-in for the app, and the changes have gone through the real app on Windows from a script speaking the same protocol)
- the line in the sidebar that names a connected agent, which hasn't been seen on screen
- saving a post from X, Instagram or TikTok while signed in to Blot's browser (the browser and saving through it have been run, but nobody has signed in to those sites in it)
- opening a project's markdown notes in Obsidian or another markdown app (every note in a test project came back exactly as it was when Blot read it again)
- bringing in a real Instagram or TikTok export (the reader was written from descriptions of those files and tried on hand-made ones)

Plans and agent sessions were taken out of this version. A plan made before still opens and can be ticked, but new ones can't be made here.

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
| `desktop/` | The Electron app: files, links, and the agents that help with notes                       |
| `docs/`    | The [guide](docs/guide.md), [design notes](docs/design.md) and [credits](docs/credits.md) |

## Licence

[MIT](LICENSE). Company logos and fonts keep their own terms, listed in the [credits](docs/credits.md).
