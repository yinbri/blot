# Using Blot

How each part works. For what it is and how to install it, see the [README](../README.md). The look is described in [design.md](design.md).

## Where your notes are

The desktop app keeps each project in its own folder, starting with `Documents/Blot/First project`. Click the project's name at the top of the window to switch, start another or show the files.

```text
First project/
  Journal/2026-12-25.html
  Pages/a-title--page-1a2b.html
  Pictures/
  Drawings/
  board.json  tasks.json  chat.json
```

Notes are HTML files, so any browser can open them. Close the app before you edit them somewhere else.

### Markdown files

A project can keep its notes as markdown files instead: choose **Keep notes as markdown files** in the project's menu. Every note is written again as a `.md` file, and the HTML file it was is moved to a `Before markdown` folder in the project. **Keep notes as HTML files** in the same menu switches back.

Headings, paragraphs, bold, italic, code, links, lists, to-dos, quotes, code blocks and dividers become markdown. Anything markdown has no way to write (a table, a callout, coloured or highlighted words, a picture, an empty line) stays in the file as the HTML it was, so nothing is lost. Each file opens with three lines about the note, which Blot needs to read it back. Obsidian and other markdown apps can open the folder, and a coding agent can read the notes straight from it.

The note looks the same in Blot either way. Only the file on disk changes.

Two limits if you edit these files in another app:

- Blot reads the markdown it writes itself. Markdown written another way (`_italic_`, `*` bullets, lists indented by two spaces, markdown tables) may come back as plain paragraphs.
- Keep the `blot:` line at the top. Without it Blot stops and says the file is damaged. Other properties an app adds up there are dropped the next time Blot saves that note. Deleted notes go to the Trash or Recycle Bin. Pictures you remove stay in `Pictures`.

A project used with the earlier version may also hold `Plans/`, `Runs/`, `decisions.json`, `councils.json` and `rules.md`. Blot leaves them where they are.

In a browser, everything is saved in that browser instead (IndexedDB). To move it to the desktop app, press ⌘K, choose **Save a copy for the desktop app**, then pick **Bring in notes from the browser** in the app's project menu.

Your notes stay on your computer until you ask Blot something. Then your message and the note it's about go to the agent you picked.

## Finding your way

A rail down the left edge has three places, and the sidebar beside it shows one at a time:

| Place       | What the sidebar shows                              |
| ----------- | --------------------------------------------------- |
| Write       | New note, Today, your pieces of work and your notes |
| Track       | Tasks                                               |
| Inspiration | The folders of everything you've kept               |

Track shows how many tasks are open. Search and settings are at the foot of the rail.

Every open page is a tab along the top. Press + for a new one, up to twelve. Ctrl-click or middle-click a row in the sidebar to open it in a new tab, or use its menu. Middle-click a tab to close it. Each tab keeps its own back and forward, and tabs are saved with the project.

At the right of the tabs are the page's options (⋯), **Share** and **Open beside**, which puts a second page next to the one you're on.

### Status

A note or a piece of work is Active, On hold, Completed or Dropped. Set it from **Status** in the note's menu. Completed and dropped ones fold away under their own headings in the sidebar, and on-hold ones sit under **On hold**.

### Dashboard

The dashboard button in the rail (desktop app) shows every project you've opened on one page: its open tasks, the notes you touched last and what you saved last. Click anything to go there. If it's in another project, Blot switches to that project first. **Focus on it** opens a project on its tasks.

## Tickets

Every task is a ticket. It has a short code made from the project's name and a number, like `FP-12`, and can carry a priority (urgent, high, medium or low) and a type (task, feature or bug) from its menu.

**List** groups tickets under Doing, Next, Ideas and Done. **Board** shows the same four as columns: drag a card to another column to change its state, or press + on a column to add one there. Blot remembers which of the two you last used.

Each ticket has a page of its own. Click a card's code on the board, or the page button on a row in the list, to open it. Its status, priority and type are along the top, and the rest is a note: write the details, drop in pictures, and ask Blot about it in the chat. The page is made the first time you open it, and it shares the ticket's name. It doesn't show in the list of notes.

## Your own agent can read and add to your notes

Claude Code and Codex, run by you outside Blot, can read a project's notes, board and tasks, and any plans and decisions left from the earlier version. In **Settings**, choose **Copy the command for Claude Code** (or Codex) and paste it in a terminal once. Blot doesn't run it and doesn't touch their settings; their own `mcp remove` takes it out again.

With Blot open on that project, they can also add to it: a new note, more words at the end of a note, a task, or a task's status. They can't delete or rewrite anything. Each change is made by the app itself, so it never lands on top of what you're typing; it shows as a small message, and the note or task says who wrote it. With Blot closed, or open on another project, they can read and nothing more.

While one of them is reading or adding, the bottom of the sidebar names it and what it last did.

## Writing

Press `/` on a page for headings, lists, to-dos, toggles, callouts, quotes, code, tables, images and links to other pages. Hover a block for its handle: `+` adds one below, drag to move it, click for Turn into, Duplicate and Delete. Select words for formatting, text colours and highlights, or to ask Blot, make a task or pin them to the board.

These also work as you type: `#` heading, `-` bullet, `1.` numbers, `[]` to-do, `>` toggle, `"` quote.

A code block is coloured by its language. Hover it to say the language, and the file and first line it's from, which numbers its lines. A block whose language is `mermaid` draws its diagram underneath, and one whose language is `math` draws its formula. The file name is a label: it doesn't open the file.

## Work

A piece of work is one thing you want to get done. It has a **Note**, a **Board** and a **Drawing**, as tabs across its top. It lives in **Write**: press + beside Work to start one, or choose **Make it a piece of work** in a note's menu. Two of the three can sit side by side, and you can drag things from the board into your writing.

A piece of work's menu can **Put on hold**, **Mark as finished** or **Drop it**. Each kind is put away under its own heading in the sidebar, with how many there are, and can be opened again from the same menu.

**Inspiration** holds everything you've kept. A board points at things in there, so one picture can be on several boards, and taking it off one doesn't delete it.

A plan made with the earlier version still opens, inside the piece of work it belongs to. Its checkboxes and progress bars work, and it saves as it was. New plans can't be made here.

### Blot's chat

In the desktop app, each piece of work has its own chat with Blot, who has read its note, its tasks, its drawing and the names of what's on its board. Ask where things stand or what's missing. Blot can also save a link you typed to the board, search Mobbin, and draw. It can't read your code yet, run anything or go online.

On a note that isn't a piece of work, the box searches your notes instead.

`+` adds a picture, a text file or something from the board, and has the note actions. You can also paste or drop files in. The microphone starts your computer's own dictation on a Mac; on Windows press Windows and H. Under the box are the code folder and the model and effort.

Under each message you can copy it, paste an answer into the note, ask again, or edit what you wrote. Editing replaces what came after it.

## Help with a note

In the desktop app, Blot can do three things with the open note, using Claude or Codex on your own plan:

- **Clean up** fixes spelling and grammar and gives the note some structure, in your own words. You see what changed first, and nothing is saved until you press **Use this**. Your version can always be put back.
- **Feedback** lists questions, gaps, risks and ideas beside the note. None of it goes into the note. You can save it as a note of its own.
- **Mind map** draws the note's outline in its drawing. See [Mind maps](#mind-maps). This one doesn't use a model.

In the chat box, type `/` to pick one by name: `/clean`, `/feedback`, `/mindmap` or `/draw`. The same actions are listed when the chat is empty, and in the + menu.

Pick the model under the message box. It's given the note's text and, for feedback, the names of what's on that work's board. Pictures are only sent when you attach them in the chat. It has no access to your files, your code or the internet.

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

### Posts that need a sign-in

For X, Instagram or TikTok posts that only show when you're signed in, press **Open Blot's browser** in the Add window. It is a browser window of Blot's own, with the site's name in its title bar. Sign in there yourself, once. After that, a link from a site you've visited there is saved the way you'd see it. Links from any other site are still opened by the throwaway window. Blot's agents can't reach this browser. **Sign out everywhere** clears it.

### Bringing in saved posts

**Bring in from Instagram or TikTok** in the Add window reads the file each of them gives you when you ask for a copy of your own data: `saved_posts.json` from Instagram, `user_data_tiktok.json` from TikTok. Tick the posts you want and they are added as links, tagged with where they came from. Their pictures aren't fetched, because opening hundreds of posts at once is the kind of thing that gets an account locked. Open a saved post and choose **New picture** to get its picture. Videos aren't downloaded.

## Drawing

Each piece of work has one drawing, for flowcharts and rough layouts, made with [Excalidraw](https://github.com/excalidraw/excalidraw). It can sit beside the board, note or chat. Blot reads the boxes, arrows and words in it, and in the desktop app can draw in it too: ask, or choose **Draw how it fits together** from the + menu. It looks at the result once and fixes what came out wrong. **Undo** under its message takes the whole change back.

### Mind maps

**Turn this note into a mind map** (or `/mindmap` in the chat) draws the note's headings and lists as a mind map in the drawing. It is made from the note's outline, so no agent is asked and nothing is sent anywhere. A plain note becomes a piece of work first, since that is what has a drawing.

To grow a map by hand, select a box and press **Tab** to add one under it, or **Enter** to add one beside it. Type its name and press Enter, or Tab to keep going from the new box. The map is laid out again each time. A box with nothing above it keeps Excalidraw's own Enter, which types into it. Shapes are only removed if your message asks for it. In the desktop app it's saved as an ordinary `.excalidraw` file in `Drawings/`.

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
