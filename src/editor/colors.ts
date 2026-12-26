/** The colours you can give words, highlights, callouts and jobs. The values live in styles.css, in a light and a dark set. */
export const INKS = ['gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'] as const
export type Ink = (typeof INKS)[number]
export const inkName = (c: Ink) => c[0].toUpperCase() + c.slice(1)
/** Only names from the list. Anything else pasted in is dropped, so a page can't bring its own styles. */
export const asInk = (c: unknown): Ink | null => INKS.find((i) => i === c) ?? null
