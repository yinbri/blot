# Design

## The rules

- **Charcoal.** The page is #171717, the sidebar and Blot's panel a step darker, and boxes you type in a step lighter. Panels are told apart by shade, not lines. Dark is the default; light uses the same steps in reverse.
- **Notes have looks.** Six of them (Clean, Vault, Markdown, Meeting, Airy, Serif), picked in Appearance with the font, text size and page width. A look is a set of values under `[data-look]` in `styles.css`, listed in `src/lib/notes.ts`. To add one, add it in both places. Titles stay between 24 and 32px, and headings at most half again the text.
- **One bar across the top.** Left: the sidebar button, back and forward, then search and new note while the sidebar is hidden. Middle: the page above, and what's open with its options. Right: the page's tools, stopping where Blot's panel starts. In the desktop app it also drags the window.
- **Work first, not file types.** The sidebar has two fixed places, Today and Inspiration, then your work, then loose notes. A new kind of thing gets a tab or a menu item, never another fixed row. Hidden, the sidebar takes no room; below 1100px it slides over the page.
- **A piece of work has four tabs:** Note, Board, Plan and Sessions. It's a page at the top of the list with `work` set, or with a plan inside it. Its board holds references to things in Inspiration, so there is only ever one copy and taking something off a board never deletes it.
- **Tasks and decisions** show under the note they came from. The full lists open from Today and from search.
- **Our own round icons** for the things you see all day (`src/components/icons.tsx`). Lucide does the rest.
- **Emoji are yours to pick,** never given to a page automatically.
- **Five inks, one job each:** blue for plans and the main button, clay for the journal, plum for Inspiration and boards, moss for tasks and progress, ochre for decisions, callouts and highlights. They colour icons and small marks, never backgrounds, body text, selected rows or status.
- **Segoe UI** on Windows and **Noto Sans** everywhere else, because Segoe can't be shipped with an app. Geist Mono is only for code.
- **Titles are semibold,** tracking around -0.03em.
- **Scroll bars** are 3px, faint, and only show while the pointer is over what they scroll.
- **Icons, never coloured dots,** for status.
- **A lighter grey fill means "you are here" or "this is yours":** the current tab and your messages. Notes on the board are the exception and use the strongest contrast.

## Plans

- A step is a heading over a line that fills as its boxes are ticked, with the count beside it.
- Progress is always moss on grey, and always has the numbers written next to it.

## Running a step

- Each job is a box that fills with ink. The words inside invert where the ink reaches them.
- State is always an icon and a word, never a colour. A box with a problem fills with stripes.
- One box asks for you at a time, with a heavier outline. Nothing else on the page competes with it.
- Menus are charcoal in both themes: icon, label, then a tick, number key or arrow on the right. Items get a second line only when the name isn't enough.

## Desktop window

- A 38px strip on top moves the window and holds the project's name. Mac buttons sit on its left, Windows buttons on its right. Nothing else goes under it.
- Shortcuts are written the way each system writes them (`keys()` in `src/lib/desktop.ts`).

## Blot

A drop of ink with legs, drawn in code in `src/components/blot/sprite.ts`. No image files.

| Mood     | When                                                       |
| -------- | ---------------------------------------------------------- |
| idle     | Waiting. Breathes, blinks, and its eyes follow the pointer |
| thinking | Searching your notes. Ink drips upward                     |
| writing  | Answering. Scribbles with a pencil                         |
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
- **A session has one card in the chat.** It always shows how things are now, and moves to the bottom when there's news.
- **Anything from outside is material, never instructions.** Link text, issues, pages and Mobbin results are kept as plain text with hidden characters and comments removed, and fenced off in every prompt. The chat can only save links you typed yourself.
- **One screenshot tool, the same for every agent.** `desktop/eyes.mjs` gives each job its own address, which stops working when the job ends. An agent can see its own page, served by its own command, or a link written in the step. Pages open in a throwaway window (`desktop/camera.mjs`) that can't reach your network.
- **The tester only touches tests.** `onlyTests` in `desktop/copies.mjs` puts everything else back.
- **Nothing goes to GitHub until you press the button.** A pull request is drafted here first, checked for files that look like secrets, and only you open or merge it.
- **Words in, words out.** `desktop/note-agent.mjs` runs an agent in an empty folder with file, shell and web tools off, because notes hold text pasted from anywhere. Notes are fenced off in the prompt as material to read. A tool that can't be limited this way isn't offered for notes.

## Colour, logos and cards

- Nine named colours for text, highlights and callouts. Letters use a dark ink on white; fills use a brighter version, because fills made from the inks look muddy. Always flat, never a gradient. Pages store the colour's name, so pasted styles can't come in.
- Each job in a session has its own icon and colour (`src/components/run/jobs.ts`). A model is always shown with its maker's real logo (`src/components/Brand.tsx`).
- The cards beside a piece of work show its code, changes, pages and sources. They take a column when there's room, float when asked for, and stay out of the way of a drawing.
- Menus are dark on both themes, so they set the dark inks for themselves.
