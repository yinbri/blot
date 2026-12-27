# Design

## The rules

- **Charcoal.** The page is #171717, the sidebar and Blot's panel a step darker, and boxes you type in a step lighter. Panels are told apart by shade, not lines. Dark is the default; light uses the same steps in reverse.
- **Notes have looks.** Six of them (Clean, Vault, Markdown, Meeting, Airy, Serif), picked in Appearance with the font, text size and page width. A look is a set of values under `[data-look]` in `styles.css`, listed in `src/lib/notes.ts`. To add one, add it in both places. Titles stay between 24 and 32px, and headings at most half again the text.
- **The window is a frame.** The sidebar and the top row share one shade, and the page sits inside as a rounded, bordered panel. The page runs right up to Blot's panel, so the handle between them is on the line you can see.
- **One row across the top, and it holds tabs.** Above the sidebar: Blot's mark and name, back and forward, and the hide button. Then a tab for each open page, and at the right the page's options, Share and Open beside, stopping where Blot's panel starts. There is no second row naming the page; the tab does that. In the desktop app the row also drags the window. On Windows, Blot's own name sits at the top of its panel, under the window buttons.
- **Three things the app is for, one at a time.** A 52px rail holds Write, Build, Track and Inspiration, and the sidebar shows only the one you're in. Which one that is comes from the page in front (`src/lib/spaces.ts`); nothing extra is stored. A new kind of thing goes inside one of them, never on the rail. Hidden, the sidebar and rail take no room; below 1100px they slide over the page.
- **Agent work shows without being opened.** A piece of work says where it stands on its sidebar row and its tab, and its stages run across the top as Note → Plan → Build → Review. An unstarted step shows who would do it and where.
- **A piece of work has a note, a board, a drawing, a plan and its sessions.** It's a page at the top of the list with `work` set, or with a plan inside it. Its board holds references to things in Inspiration, so there is only ever one copy and taking something off a board never deletes it.
- **Tasks and decisions** show under the note they came from. The full lists are in Track.
- **Our own round icons** for the things you see all day (`src/components/icons.tsx`). Lucide does the rest.
- **Emoji are yours to pick,** never given to a page automatically.
- **Five inks, one job each:** blue for plans and the main button, clay for the journal, plum for Inspiration and boards, moss for tasks and progress, ochre for decisions, callouts and highlights. They colour icons and small marks, never backgrounds, body text or selected rows. On the rail, the space you're in takes the ink of what it holds.
- **Segoe UI** on Windows and **Noto Sans** everywhere else, because Segoe can't be shipped with an app. Geist Mono is only for code.
- **Titles are semibold,** tracking around -0.03em.
- **Scroll bars** are 3px, faint, and only show while the pointer is over what they scroll.
- **Icons, never coloured dots,** for status. The icon carries the colour: blue for working or doing, ochre for waiting or next, purple for an idea, moss for ready or done, red for failed.
- **Red means it goes away.** Anything that deletes, removes or discards is red before you point at it, and the button that confirms it is filled red (`danger` on `MenuItem`, `danger` and `dangerQuiet` on `Button`). Nothing else is red except a failure.
- **A lighter grey fill means "you are here" or "this is yours":** the current tab and your messages. Notes on the board are the exception and use the strongest contrast.

## Plans

- A step is a heading over a line that fills as its boxes are ticked, with the count beside it.
- Progress is always moss on grey, and always has the numbers written next to it.

## Running a step

- Each job is a box that fills with ink. The words inside invert where the ink reaches them.
- State is always an icon and a word. Colour may join them but never stands in for them. A box with a problem fills with stripes.
- One box asks for you at a time, with a heavier outline. Nothing else on the page competes with it.
- Menus are charcoal in both themes: icon, label, then a tick, number key or arrow on the right. Items get a second line only when the name isn't enough.

## Desktop window

- A 38px strip on top moves the window and holds the project's name. Mac buttons sit on its left, Windows buttons on its right. Nothing else goes under it.
- Shortcuts are written the way each system writes them (`keys()` in `src/lib/desktop.ts`).

## Blot

A small violet octopus with arms that curl at the ends, drawn in code in `src/components/blot/sprite.ts`. No image files. The bots he hands work to are nine other sea animals from the same file: a session shows a crab for a bug, a whale for a feature and a fish for anything small, in the colour of whoever makes its model, and each council temper has an animal of its own.

| Mood     | When                                                       |
| -------- | ---------------------------------------------------------- |
| idle     | Waiting. Breathes, blinks, and its eyes follow the pointer |
| thinking | Searching your notes. Looks up, from side to side          |
| writing  | Answering. Looks down and lets out a little ink            |
| happy    | You kept a suggestion. Hops                                |
| asleep   | Nothing has happened for 45 seconds                        |

He sits at the top of his panel at one size. He stops when off screen, and holds still under reduced motion.

## Motion

Timings live in `src/lib/motion.ts`.

- Things used constantly (search, typing, switching views) are instant or a 150ms fade.
- Things that move show where they went: the sidebar marker, a task changing group.
- Exits are faster than entrances. No bounce. Buttons press to 0.96.
- One showpiece: black and white trade places in a circle from the button you pressed.

## Where the ideas came from

| Source                            | Used for                                                                                                                                                                                                 |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| emilkowalski/skills               | When not to animate, easing curves, popovers growing from their trigger                                                                                                                                  |
| jakubkrehel/skills                | Exact durations and press scale, stroke weights, no-bounce springs                                                                                                                                       |
| transitions.dev                   | The sliding tab marker, text swap and panel reveal patterns, rewritten rather than copied                                                                                                                |
| shadcn/ui                         | Component structure, token names and `components.json`, so its components can be added later                                                                                                             |
| Magpie                            | The board: folder pills, column grid, viewer with a details side, add window                                                                                                                             |
| microinteractions.dev (MIT)       | The resize handle that meets the pointer, and the heading ticks beside a page                                                                                                                            |
| Obsidian UI (MIT)                 | The Discover button on an empty folder, rewritten without its dependencies                                                                                                                               |
| T3 Code (MIT)                     | A session's page: the working timer, the band of light on what it's doing, the work log folded under each turn, and the composer's send, steer and stop button. Ported and rewritten for Blot's sessions |
| Notion and others, through Mobbin | Slash menu, block handle, selection toolbar, page options                                                                                                                                                |

React Bits, Aceternity, Cult UI, Gelatin UI, motion-primitives, Animate UI and libraries.dev were only skimmed from their home pages. None of their components are in the app.

The interface is built on npm packages: Radix, cmdk, Sonner, Tiptap, Motion and Excalidraw. Excalidraw wears our colours, gets its fonts from the app, and its library button is hidden because it leads to another site. No outside skill was installed.

## Agents and notes

- **An agent never edits a note.** It proposes a version, you compare it, you choose. Feedback stays beside the note, and plans are separate files.
- **Check the answer, don't trust it.** `src/lib/tidy.ts` numbers every line before it's sent and compares what comes back. Dropped lines are put back, pictures and code return exactly as they were, links can't be invented, and a rewrite is thrown away.
- **One lead for each piece of work, and it can only talk.** `src/lib/lead.ts` gives it the note, plan, board names and session reports. It has no tools. It can suggest starting a step, passing a message on or changing the plan, and each is a button. The app checks every suggestion against the real plan first: merged steps can't be changed, and steps that don't exist are dropped.
- **The app decides the order, not an agent.** One step runs at a time. It stops for questions, failures and merging, and only you merge. "Start the next step after each merge" is off until you turn it on.
- **A fresh session for each step.** It gets the plan, its own step and short reports from the merged steps before it. Reports are fenced off as material to read, like notes.
- **A session can be written to until it's merged.** If your message changes the code, the review and checks run again. If it only gets an answer, nothing is rerun. What's needed to pick it up later is kept in its file under `Runs/`.
- **A session doesn't need a plan.** One started from Build runs the same loop with the step left out. With Team off, it's one agent and no review. With it on it's reviewed, and tested and proved when the folder has a check. One that only answered is never reviewed. It opens as a page or beside one.
- **A session has one card in the chat.** It always shows how things are now, and moves to the bottom when there's news.
- **Anything from outside is material, never instructions.** Link text, issues, pages and Mobbin results are kept as plain text with hidden characters and comments removed, and fenced off in every prompt. The chat can only save links you typed yourself.
- **Two tools, the same for every agent: a screenshot and a browser.** `desktop/eyes.mjs` gives each job its own address, which stops working when the job ends. An agent can see its own page, served by its own command, or a link written in the step. Its own page can also stay open for the length of a turn and be used with real mouse and key events; the page is only ever read by script, never changed by it. Pages open in a throwaway window (`desktop/camera.mjs`) that can't reach your network, and an agent's own page can reach nothing but its one port.
- **The tester only touches tests.** `onlyTests` in `desktop/copies.mjs` puts everything else back.
- **Nothing goes to GitHub until you press the button.** A pull request is drafted here first, checked for files that look like secrets, and only you open or merge it.
- **Words in, words out.** `desktop/note-agent.mjs` runs an agent in an empty folder with file, shell and web tools off, because notes hold text pasted from anywhere. Notes are fenced off in the prompt as material to read. A tool that can't be limited this way isn't offered for notes.
- **A council talks, and only you agree.** `desktop/council.mjs` asks each seat alone, in an empty folder with no tools, so only Claude and Codex can sit. The first answers are blind. The second round shows the others by letter, never by model, so nobody defers to a name. The chair picks an answer and keeps the dissent: it never blends one nobody argued for. Two rounds, then it stops. Saving a decision is a button you press.

## Colour, logos and cards

- Nine named colours for text, highlights and callouts. Letters use a dark ink on white; fills use a brighter version, because fills made from the inks look muddy. Always flat, never a gradient. Pages store the colour's name, so pasted styles can't come in.
- Each job in a session has its own icon and colour (`src/components/run/jobs.ts`). A model is always shown with its maker's real logo (`src/components/Brand.tsx`).
- The cards beside a piece of work show its code, changes, pages and sources. They take a column when there's room, float when asked for, and stay out of the way of a drawing.
- Menus are dark on both themes, so they set the dark inks for themselves.
