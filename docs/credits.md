# Credits

Blot is built on [Electron](https://www.electronjs.org), [React](https://react.dev), [Vite](https://vite.dev), [Tailwind CSS](https://tailwindcss.com), [Radix](https://www.radix-ui.com), [Tiptap](https://tiptap.dev), [Excalidraw](https://github.com/excalidraw/excalidraw), [Motion](https://motion.dev) and [Lucide](https://lucide.dev). Every package keeps its own licence.

- **Fonts:** Inter, Noto Sans, Source Serif 4 and Geist Mono, under the SIL Open Font License. The drawing fonts come with Excalidraw.
- **Company logos:** the X and Pinterest marks come from [Simple Icons](https://simpleicons.org) (CC0). The others come from [Lobe Icons](https://github.com/lobehub/lobe-icons), under the licence below.
- **Code, diagrams and formulas in a note:** [lowlight](https://github.com/wooorm/lowlight) and [highlight.js](https://highlightjs.org) (MIT and BSD 3-Clause) colour code, [Mermaid](https://mermaid.js.org) (MIT) draws diagrams and [KaTeX](https://katex.org) (MIT) sets formulas. All three ship inside the app; none is fetched from the internet.
- **Ideas for the look** are listed in [design.md](design.md). The agent-facing notes, work statuses and code blocks follow ideas from [Inkdrop](https://www.inkdrop.app).

The logos belong to their companies. They only show which tool or site something came from. Blot isn't made or endorsed by any of them.

## Lobe Icons

```text
MIT License

Copyright (c) 2023 LobeHub

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```

## T3 Code

Plans and agent sessions were taken out of this version of Blot and are kept on the `with-build` branch, so the session parts described here are there, not here. The model picker and the controls under a message are still in the app.

A session's page borrows from [T3 Code](https://github.com/pingdotgg/t3code)'s chat: the working timer, the band of light across what it's doing, the work log, the row for each subagent, the composer's round button, and the controls under a message (copy, reply, write again, the time). Sessions are set in Inter, as T3 Code is. The parts were ported and rewritten; they are in `src/components/session` and the `.qs-` rules in `src/styles.css`. The model picker (`src/components/run/ModelPicker.tsx`, the `.mp` rules) follows T3 Code's: a rail of providers under Favorites, a search box over the list of models, and a column for effort, at its measures. A session that works in your own folder keeps its undo points the way T3 Code's `GitVcsDriver` keeps checkpoints: commits made through an index of their own and held under a private ref, so your branch and index are never touched (`InPlace` in `desktop/copies.mjs`, rewritten).

```text
MIT License

Copyright (c) 2026 T3 Tools Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Orca

How a session reads follows Orca's chat: the 13px type on a 20px line, the width of the column, the bubble around your own messages, how answers are formatted (lists, headings, quotes, code), the box you write in, and the colours of changed lines. The values were read from its source (`src/renderer/src/components/native-chat`) and written again as plain CSS, with every colour mixed from Blot's own; they are in the "How a session reads" rules in `src/styles.css` and `src/components/session/Markdown.tsx`.

Running several sessions at once, each in a Git worktree of its own, is Orca's idea too. None of its code was read for that: the rules for what takes turns are in `desktop/runs.mjs`.

```text
MIT License

Copyright (c) 2026 Lovecast Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
