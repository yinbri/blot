/** How notes look. Every look works in light and dark; the values behind each live in styles.css under [data-look]. */
export const LOOKS = [
  { id: 'clean', name: 'Clean', about: 'Like Notion' },
  { id: 'vault', name: 'Vault', about: 'Like Obsidian' },
  { id: 'markdown', name: 'Markdown', about: 'Like VS Code’s preview' },
  { id: 'meeting', name: 'Meeting', about: 'Like Granola' },
  { id: 'airy', name: 'Airy', about: 'Like Cluely' },
  { id: 'serif', name: 'Serif', about: 'Bookish headings' },
] as const
export const FONTS = [
  { id: 'look', name: 'Match look' },
  { id: 'inter', name: 'Inter' },
  { id: 'system', name: 'System' },
  { id: 'app', name: 'Noto Sans' },
  { id: 'serif', name: 'Serif' },
  { id: 'mono', name: 'Mono' },
] as const
export const SIZES = [
  { id: 's', name: 'Small' },
  { id: 'm', name: 'Normal' },
  { id: 'l', name: 'Large' },
  { id: 'xl', name: 'Largest' },
] as const
export const WIDTHS = [
  { id: 'narrow', name: 'Narrow' },
  { id: 'normal', name: 'Normal' },
  { id: 'wide', name: 'Wide' },
] as const

type Id<T extends readonly { id: string }[]> = T[number]['id']
export type Notes = { look: Id<typeof LOOKS>; font: Id<typeof FONTS>; size: Id<typeof SIZES>; width: Id<typeof WIDTHS> }
export const NOTES: Notes = { look: 'clean', font: 'look', size: 'm', width: 'normal' }

const known = <T extends readonly { id: string }[]>(list: T, id: unknown, otherwise: Id<T>) =>
  (list.find((x) => x.id === id)?.id ?? otherwise) as Id<T>
/** Saved settings may come from an older or newer version, so anything unknown falls back. */
export const tidyNotes = (n: Partial<Notes> | undefined): Notes => ({
  look: known(LOOKS, n?.look, NOTES.look),
  font: known(FONTS, n?.font, NOTES.font),
  size: known(SIZES, n?.size, NOTES.size),
  width: known(WIDTHS, n?.width, NOTES.width),
})
