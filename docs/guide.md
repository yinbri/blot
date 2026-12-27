# Using Blot

How each part works. For what it is and how to install it, see the [README](../README.md). The look is described in [design.md](design.md).

## Where your notes are

The desktop app keeps each project in its own folder, starting with `Documents/Blot/First project`. Click the project's name at the top of the window to switch, start another or show the files.

```text
First project/
  Journal/2026-12-25.html
  Pages/a-title--page-1a2b.html
  Plans/a-calmer-composer--plan-3c4d.html
  Pictures/
  Drawings/
  Runs/
  board.json  tasks.json  decisions.json  chat.json  rules.md
```

Notes are HTML files, so any browser can open them. Close the app before you edit them somewhere else. Deleted notes go to the Trash or Recycle Bin. Pictures you remove stay in `Pictures`.

In a browser, everything is saved in that browser instead (IndexedDB). To move it to the desktop app, press ⌘K, choose **Save a copy for the desktop app**, then pick **Bring in notes from the browser** in the app's project menu.

Your notes stay on your computer until you start a step. Then the step, the notes and pictures listed in its box, your house rules and the code go to the agents you picked.

## Finding your way

A rail down the left edge has four places, and the sidebar beside it shows one at a time:

| Place       | What the sidebar shows                                   |
| ----------- | -------------------------------------------------------- |
| Write       | New note, Today and your notes                           |
| Build       | New session, Blot, your sessions and your pieces of work |
| Track       | Tasks, Decisions and Council                             |
| Inspiration | The folders of everything you've kept                    |

Build shows a number when something is waiting for you and a dot while an agent is working. Track shows how many tasks are open. Search and settings are at the foot of the rail.

Every open page is a tab along the top. Press + for a new one, up to twelve. Ctrl-click or middle-click a row in the sidebar to open it in a new tab, or use its menu. Middle-click a tab to close it. Each tab keeps its own back and forward, and tabs are saved with the project.

At the right of the tabs are the page's options (⋯), **Share** and **Open beside**, which puts a second page next to the one you're on.

## Tickets

Every task is a ticket. It has a short code made from the project's name and a number, like `FP-12`, and can carry a priority (urgent, high, medium or low) and a type (task, feature or bug) from its menu.

**List** groups tickets under Doing, Next, Ideas and Done. **Board** shows the same four as columns: drag a card to another column to change its state, or press + on a column to add one there. Blot remembers which of the two you last used.

## Council

Ask a few models the same question and see where they agree. Open **Council** under Track, write the question and press **Call the council**.

1. **Each on their own.** Every member answers without seeing the others.
2. **After reading each other.** Each one reads the other answers with the names taken off, and says whether it changed its mind.
3. **The chair sums up.** One model counts the votes, picks the best-argued answer, and lists what everyone agrees on, where they still split and what would settle it.

A council has two to five members. Each has a model and a temper: Skeptic, Builder, Advocate, Dreamer, Historian or Minimalist. Change either from the member's card, and pick the chair beside them. Members are Claude and Codex models only, because Gemini can't be kept away from your files. No member can read files, run anything or go online: they get your question and nothing else.

The council never decides for you. Press **Agree, and save as a decision** to keep the recommendation in Decisions, or **Push back** to ask again. A council uses your plan with each provider, about twice per member plus once for the chair.

## Plans

A plan is a note with three extra blocks: **Step**, **End goal** and **Testing**. Progress bars come from the checkboxes. Type `/step` on any page to add one, or use a task's menu to move it into a plan. The end goal can show pictures from the board.

## Starting a step

In the desktop app, press **Start** under a step. You need a code folder that uses Git and has at least one commit, and at least one agent installed and signed in:

| Agent  | Tool            | Sign in with        |
| ------ | --------------- | ------------------- |
| Claude | Claude Code     | `claude auth login` |
| Codex  | Codex CLI       | `codex login`       |
| Gemini | Antigravity CLI | `agy login`         |

Blot starts these tools as they are. It never sees your passwords or sign-in keys.

What happens next:

1. **Show the bug**, or write a test for something new. Blot checks that the test really fails.
2. **Write** the smallest change, in a separate copy of your code.
3. **Unit tests**, if you turned on **A separate tester**. Another model writes tests for the change. It can only add or change test files: anything else it touches is taken back out.
4. **Review** by a different model, up to three rounds. Every problem it reports needs a command that fails. Blot runs that command again and ignores the problem if it doesn't.
5. **Prove.** Your tests must pass with the change and fail without it.

Steps marked risky, or that touch things like logins, payments or stored data, get a final check by another model. Your code doesn't change until you press **Merge**.

An unstarted step shows who would write it, who would test it and how the agents work, taken from the last step you set up. Under the plan's progress bar is the code folder, its branch, and a note that each step is built in a copy of its own.

By default you get Claude to write, Gemini to review and Codex for the final check. If one is missing, the next one you have takes its place. **House rules** are kept in `rules.md` in the project folder, and every agent reads them. Reviewers can suggest one, but only you can add it.

### Sessions without a plan

For a quick fix or a question about your code, open **Build** and press **New session**. Write what you want, pick the agent and how much it may do without asking, and send. By default it works in a copy of your code, the same as a step, and nothing reaches your branch until you press **Merge**. Turn **Worktree** off and it works in your folder itself, like a terminal agent.

- **Folder and worktree.** Under the box, the folder's name opens the code folders you've used lately, with **Open a folder** for a new one. The menu beside it has the **Worktree** switch. On, the session works in a copy of its own, and **Branch** picks the branch that copy starts from; to merge a session that started from another branch, your folder has to be on that branch. Your choice is remembered.
- **Worktree off: your folder itself.** The agent edits your real files on the branch the folder is on. Blot never commits, stages or switches branches there; committing is yours. The changes card lists only what the session changed, not work of yours that was already unsaved, and **Undo last change** puts back only the files its last turn changed (press it again for the turn before); edits you made to other files, before or since, stay. Files your `.gitignore` leaves out aren't covered by Undo. Removing the session forgets it and leaves your files as they are. It's one agent only: a team tests and reviews in copies, so Team needs Worktree on. On Windows, an agent that isn't given full access can't run commands, so it can edit but not try things out.
- **Team.** Off, one agent does the work. On, a second model reviews it, and if the code folder has a check saved from a plan step, a tester writes unit tests and the check has to pass. The line under the box says who would do what. The switch is only there when the session works in a copy of your code.
- **While it works** you see a timer, what it's doing now, and a log of what it read, changed and ran, which folds away when the turn ends. A team session also shows its stages as boxes that fill.
- **Change its model.** In an open session the model's name under the box opens the picker with that agent's models and effort. The change applies from its next turn and the conversation carries on. A session stays with the agent it started with; for another agent, start a new session.
- **Write to it** at any time. Send becomes Stop while it works; once you type, your message is sent for its next turn.
- **Answers.** An agent's answer is drawn as a chat message: paragraphs, short lists, `code`, and code blocks with a copy button. Under each message are small controls: copy it, reply to it (it's quoted in the box), and when it was said. Under your own, write it again puts it back in the box. The newest answer shows its controls; older ones show them when you point at them.
- **What it said and did.** Between the folded steps you read what the agent said along the way. Open the steps to see each command; one that printed something opens to show it, and one that wasn't allowed or failed says so.
- **Subagents.** Each one an agent starts gets a row: its task, how many steps it took, and a tick when it's done. Open it for what it was asked, what it did and what it reported. While a session works, its subagents are also listed under it in the sidebar.
- **Usage.** The Details pane shows how many tokens the session used, and the cost when the agent reports one (Claude does, at list prices).
- **The panel on the right.** Beside a session the Blot panel gets tabs. **Changes** shows what the session changed as a diff, a file at a time, each file folding away under its name. **Files** lists the code as the session has it, changed files first, and opens any of them to read. **Details** shows where it works, each agent and its subagents, what it used and how much it changed. The plus opens a pane; "Read the changes" in the thread opens Changes. Once a session is merged or removed its code is no longer kept apart, so Changes lists the files and Files has nothing to show.
- **Findings and pull requests.** A team session shows what its reviewer found, the screenshots agents took, and a **Pull request** button next to Merge.
- **Beside a page.** Hover a session in the sidebar and press the columns button, or choose New session under **Open beside**, to keep it next to a note.
- **Remove** an ended session to delete its copy and branch, from its row's menu in the sidebar or from the Details pane. It asks first.

A session that only answered a question isn't reviewed.

### Carrying on in Claude Code or Codex

A finished session can be picked up in the agent's own program. In the session's **Open in** menu, choose **Carry on in Claude Code** (or Codex). A terminal opens in the session's folder with the same conversation, so it knows everything that was done. From then on the session says it was carried on there: Blot hasn't checked anything changed outside it. This works until the session is merged or removed, since its files go then.

### Your own agent can read and add to your notes

Claude Code and Codex, run by you outside Blot, can read a project's notes, plans, board, tasks and decisions. In **Settings**, choose **Copy the command for Claude Code** (or Codex) and paste it in a terminal once. Blot doesn't run it and doesn't touch their settings; their own `mcp remove` takes it out again.

With Blot open on that project, they can also add to it: a new note, more words at the end of a note, a task, a task's status, a decision, or the ticks on a plan step. They can't delete or rewrite anything. Each change is made by the app itself, so it never lands on top of what you're typing; it shows as a small message, and the note, task or decision says who wrote it. With Blot closed, or open on another project, they can read and nothing more.

While one of them is reading or adding, the bottom of the sidebar names it and what it last did.

### What's left to the agents' own apps

- **Cloud sessions.** Claude Code can run a session in the cloud, but its work never lands in a copy on your computer, so Blot would have nothing to prove or merge. Use **Carry on in Claude Code** and start one from there.
- **Codex's app server.** OpenAI's newer way to embed Codex can't yet be told to leave out your own Codex settings and rules, which Blot relies on to keep a session boxed in. Blot keeps using `codex exec` until it can.

### Several at once

Up to three sessions can work at the same time, each in a copy of its own. Start another while one is working, and switch between them in the sidebar. A few things still take turns, so they can't trip each other up:

- **Your folder itself.** Only one session with Worktree off works in a code folder at a time, and nothing is merged into that folder while it does.
- **Merges.** One at a time. If two sessions changed the same lines, the second merge is refused and nothing is changed.
- **Checks.** The commands Blot runs for sessions on the same code, such as your tests, run one after another, so two don't fight over a port.
- **A plan's steps.** Still in order. A quick session, or a step of another plan, can work beside one.

When something is merged, any other session that started from the code as it was says so: it was checked against the older code. It can still be merged if nothing clashes.

### Attempts

A step can be tried more than one way. In its setup, set **Attempts** to two or three. The first goes to the writer you picked, and the others to your other signed-in agents; with only one agent, it makes them all. Each is told to lean a different way: the most direct change, a different design, the sturdiest version. Whoever writes an attempt doesn't also review it when you have someone else who can. They work side by side, each through the whole of test, write, review and prove.

Under the step there's a tab for each: who made it, how much it changed, and whether it was proved. Open one to read its changes. **Keep this one** merges it and removes the others, after asking. Every attempt has to have finished or been stopped first. For a pull request, discard the attempts you don't want first, and the button comes back on the one that's left.

Each attempt uses your plan again, so the number isn't remembered: the next step starts back at one. Attempts count towards the three that can work at once.

### Pull requests

If your code is on GitHub, a finished step also has a **Pull request** button. An agent reads the change, writes the title and description, and lists anything worth putting right first. You can edit all of it. Nothing is sent until you press **Open pull request**. Then Blot pushes one branch and opens the pull request with your own GitHub tool, `gh` (sign in with `gh auth login`). You merge it on GitHub, and Blot brings the result into your folder when you ask.

### What agents can reach

- Agents can only write in their copy, with no internet. On a Mac they also can't read places like `~/.ssh`, your Chrome data or your keychain. They can still read other files on your computer.
- Claude and Codex have two tools from Blot (Gemini doesn't yet), and what they saw is shown in the session:
  - **A screenshot** of a web page: the agent's own page on your computer, or a link that's written in the step, and nothing else.
  - **A browser** for its own page. It gives the command that serves the page, and Blot keeps that running in a window you never see. The agent can then look, click, type, press keys, scroll and read the page and its console errors, change the code, and look again. Blot picks the port, so two sessions never clash. The page can't reach the internet, and the window can't leave that one port. When the agent's turn ends, the page and the command are stopped.
- On Windows the browser only works in a session with full access, because without it agents there can't run commands at all.
- Your own Claude and Codex settings, plugins, skills and tools aren't loaded for these jobs.
- An agent may hand part of its job to subagents (Claude needs Claude Code 2.1.211 or newer). They work in the same copy under the same limits. For Claude's, the session shows what each was asked, what it did and what it reported. Codex only says that a subagent started and finished.
- **Full access** lifts those limits for the writer. It's never remembered from one step to the next.
- Copies are kept in `~/.blot/copies` and removed when you merge or discard.
- **Ask me, on Windows.** Agents there can't be boxed in, so normally a writer can't run commands at all. With **Ask me**, a Claude writer puts each command it wants to you: **Run it** or **Skip it**. One you allow runs without limits on what it can reach. No answer in half an hour, or stopping the session, counts as no. A command too long to show in full is refused without asking.
- **With my setup.** A Claude writer runs as you have Claude Code set up: your own settings, skills, hooks, plugins and tools, and whatever those allow or reach. On Windows it also asks before a command your settings don’t already allow. The skill it used is shown in the session. Blot can't keep your tools off the internet, so this is chosen per session and never remembered. Reviewers, testers and other agents still work alone.
- On Windows, your check runs without these limits, and you're asked before anything a reviewer wrote is run.

Gemini and the Windows version of this are built from the documentation and haven't been run yet.

## Writing

Press `/` on a page for headings, lists, to-dos, toggles, callouts, quotes, code, tables, images and links to other pages. Hover a block for its handle: `+` adds one below, drag to move it, click for Turn into, Duplicate and Delete. Select words for formatting, text colours and highlights, or to ask Blot, make a task, record a decision or pin them to the board.

These also work as you type: `#` heading, `-` bullet, `1.` numbers, `[]` to-do, `>` toggle, `"` quote.

A code block is coloured by its language. Hover it to say the language, and the file and first line it's from, which numbers its lines. A block whose language is `mermaid` draws its diagram underneath, and one whose language is `math` draws its formula. The file name is a label: it doesn't open the file.

## Work

A piece of work is one thing you want to get done. It has a **Note**, a **Board**, a **Drawing**, a **Plan** and its agent **Sessions**. It lives in **Build**: press + beside Work to start one, or choose **Make it a piece of work** in a note's menu. A note with a plan inside it counts as work already. **Board beside** opens its board next to the note, and you can drag things from it into your writing.

Across the top of a piece of work is a strip of its stages: **Note → Plan → Build → Review**, with a tick on each finished one and a count beside it. Build opens the plan at the first unfinished step, and Review opens the session that's waiting for you. Board, Drawing and Sessions are links beside it.

In the sidebar, each piece of work with a plan says where it stands: Not started, Step 2 of 3, Needs you, Ready to merge, Couldn't finish or All steps done. A tab shows the same mark while an agent is working or waiting.

A piece of work's menu can **Put on hold**, **Mark as finished** or **Drop it**. Each kind is put away under its own heading in the sidebar, with how many there are, and can be opened again from the same menu.

**Inspiration** holds everything you've kept. A board points at things in there, so one picture can be on several boards, and taking it off one doesn't delete it.

### The chat box

`+` adds a picture, a text file or something from the board, and has the note actions. You can also paste or drop files in. The microphone starts your computer's own dictation on a Mac; on Windows press Windows and H. Under the box are the code folder, its branch, and the model and effort.

Under each message you can copy it, paste an answer into the note, ask again, or edit what you wrote. Editing replaces what came after it, except for sessions.

### The lead chat

In the desktop app, each piece of work has its own chat with Blot, who has read its note, plan and session reports. Ask where things stand, or say what you've changed your mind about. Blot can suggest changing the plan, starting a step or passing a message to a session. Nothing happens until you press the button.

Every step gets a fresh session that reports back to this chat: what it did, what was checked, and anything it needs to ask. Answer there, or open **Sessions** to talk to one directly. You can keep writing to a session until you merge it. If you'd rather collect feedback than send it, choose **Keep in a note** beside the message box.

A plan's steps run one at a time, in order, though other sessions can work beside them. The first one asks who does what, and the ones after it use the same choices. Turn on **Start the next step after each merge** to keep going. You always do the merging.

## Help with a note

In the desktop app, Blot can do three things with the open note, using Claude or Codex on your own plan:

- **Clean up** fixes spelling and grammar and gives the note some structure, in your own words. You see what changed first, and nothing is saved until you press **Use this**. Your version can always be put back.
- **Feedback** lists questions, gaps, risks and ideas beside the note. None of it goes into the note. You can save it as a note of its own.
- **Make a plan** writes a separate plan with steps, an end goal and testing. The note stays as it is.

Pick the model under the message box. It's given the note's text and, for feedback and plans, the names of what's on that work's board. Pictures are only sent when you attach them in the chat. It has no access to your files, your code or the internet.

## Board

Drop, paste or add pictures, links and notes. Drag a card onto a folder to file it. Search looks at titles, notes, tags, folders and colours.

In the desktop app, a link you add gets its picture and words:

| Link           | What you get                                                                                                                        |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| X post         | A picture of the post, its words and who wrote it                                                                                   |
| Pinterest pin  | The full picture and its title                                                                                                      |
| GitHub issue   | Its title and text. Paste one into a note to fill the note in                                                                       |
| Any other page | A picture of the page                                                                                                               |
| Mobbin         | Search it from the board's Add window, or ask Blot. You sign in to Mobbin in your own browser, and it needs one of their paid plans |

Pages are opened in a hidden window that isn't signed in to anything and is thrown away afterwards, so pages that need a login won't show. Blot never asks for your X, Pinterest or Mobbin password.

## Drawing

Each piece of work has one drawing, for flowcharts and rough layouts, made with [Excalidraw](https://github.com/excalidraw/excalidraw). It can sit beside the board, note or chat. Blot reads the boxes, arrows and words in it, and in the desktop app can draw in it too: ask, or choose **Draw how it fits together** from the + menu. It looks at the result once and fixes what came out wrong. **Undo** under its message takes the whole change back. Shapes are only removed if your message asks for it. In the desktop app it's saved as an ordinary `.excalidraw` file in `Drawings/`.

## Shortcuts

On Windows, use Ctrl for ⌘ and Shift for ⇧.

| Keys        | Does                                  |
| ----------- | ------------------------------------- |
| ⌘K          | Search and commands                   |
| ⌘F          | Find in the page                      |
| ⌘J          | Open or minimise Blot                 |
| ⌘\          | Hide or show the sidebar              |
| ⌘N          | New page (desktop app)                |
| ⌘[ and ⌘]   | Back and forward (desktop app)        |
| ⌘D          | Duplicate a block                     |
| ⇧⌘↑ ⇧⌘↓     | Move a block                          |
| /           | Search the board                      |
| Shift-click | Select several board items            |
| ← →         | Next and previous in the board viewer |
| Arrow keys  | Move an item on the free canvas       |

Pages can sit inside other pages. Press + on a page in the sidebar to add one inside it, or drag a page onto another. Deleting a page moves what was inside it up a level.

To change how notes look, open settings at the foot of the rail and choose **Appearance**.

Drag the edge of the sidebar or Blot to resize it. Drag it nearly shut to fold it, double-click to reset, Esc to cancel.

If you used this app when it was called Workspace, your notes stay in `Documents/Workspace`, and Blot keeps using that folder, your settings and `~/.workspace`.
