# What we took from AppFlowy, AFFiNE and Supabase

Notes from reading the three projects in December 2026. Ideas and looks only: every line of code here is our own.

## AppFlowy

Good: one spacing scale (4, 6, 8, 12, 16, 20) used for gaps and corners alike, menus with a hairline border and a soft shadow, and colour families that pair a pale fill with a dark text of the same hue. Find in page is the feature we were missing. The outline and link previews we already had.

Left out: the gradients on covers, buttons and the AI panel. They're the part that looks childish. Colour here is always flat.

## AFFiNE

- Small controls: 28 or 32 high, 8 round, 12 to 15px text at medium weight.
- Hover is a thin layer over whatever is there, so a coloured control stays its own colour.
- Menus: 8 padding, 4 between items, small corners inside, 20px icons, very thin dividers. A destructive item only turns red when you point at it.
- A chosen item tints its icon instead of filling the row.
- Properties sit at the top of a page as quiet rows: icon, name, value.

## Supabase

- Colours are named by job, not by hue, and each has a light and a dark value.
- Floating things get two or three soft shadows plus a one pixel ring, not one heavy shadow.
- One focus ring for the whole app, drawn outside the control, and inside it in dense rows. It never animates.
- Animate only the properties that change.
- Small buttons get a larger invisible area to hit.
- A disabled control says why.

## Where it went

| Idea                                              | Where                                          |
| ------------------------------------------------- | ---------------------------------------------- |
| Colour families for highlights, text and callouts | `src/editor/colors.ts`, `src/styles.css`       |
| Hover layer, menu spacing, red on hover           | `src/styles.css`, `src/components/ui/menu.tsx` |
| Quiet rows of icon, name and value                | `src/components/Summary.tsx`                   |
| Find in page                                      | `src/editor/FindBar.tsx`                       |
| Layered shadows, larger hit areas                 | `src/styles.css`                               |

## Left for later

Columns, databases and nested inline comments. Each is a large feature on its own, and none helps with getting one piece of work done.
