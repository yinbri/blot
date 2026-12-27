/**
 * Blot and the bots: Blot is the curly one who leads, and the bots he hands work to are other sea animals.
 * Each is drawn in code from a few circles, boxes and outlines. No image files.
 *
 *   # colour   + shade   o shine   e eye   . empty
 */
export type Mood = 'idle' | 'thinking' | 'writing' | 'happy' | 'asleep'
export type Tone = '#' | '+' | 'o' | 'e' | '.'
export type Animal = 'fish' | 'whale' | 'starfish' | 'crab' | 'jelly' | 'turtle' | 'puffer' | 'shark' | 'ray'
export type Kind = 'blot' | Animal
export const ANIMALS: Animal[] = ['fish', 'whale', 'starfish', 'crab', 'jelly', 'turtle', 'puffer', 'shark', 'ray']

/** What each maker's bots are coloured. Blot keeps his own. */
const INKS: Record<string, string> = { claude: 'orange', codex: 'green', antigravity: 'blue', gemini: 'purple', cursor: 'gray' }
export const inkOf = (provider?: string) => (provider ? INKS[provider] : undefined)
/** The animal for a kind of work: a crab for bugs, a whale for features, a fish for small things. */
export const animalOf = (work?: string): Animal => (work === 'bug' ? 'crab' : work === 'feature' ? 'whale' : 'fish')

type Look = { x: -1 | 0 | 1; y: -1 | 0 | 1 }
type Point = [number, number]
/**
 * Later parts sit on top. e is an ellipse [cx, cy, rx, ry] (maxY cuts it off flat), r a box [x, y, w, h], poly an
 * outline and p single blocks. A part with no tone is the main colour and gets a shaded edge.
 */
type Part = { e?: number[]; maxY?: number; r?: number[]; poly?: Point[]; p?: Point[]; c?: Tone }
type Spec = { parts: Part[]; shine: Point; eyes: Point[] }
type Sprite = { side: number; cells: [number, number, Tone][]; eyes: Point[] }

const star = (cx: number, cy: number, out: number, inn: number): Point[] =>
  Array.from({ length: 10 }, (_, i) => {
    const a = ((-90 + 36 * i) * Math.PI) / 180
    const r = i % 2 ? inn : out
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
  })

// prettier-ignore
const SPECS: Record<Animal, Spec> = {
  fish: {
    parts: [{ poly: [[16, 12], [22, 6], [22, 18]] }, { poly: [[8, 8], [13, 3], [14, 8]] }, { e: [10.5, 12, 7.5, 5.2] }, { r: [11, 13, 3, 1], c: '+' }, { r: [12, 14, 2, 1], c: '+' }],
    shine: [6, 9],
    eyes: [[6, 11]],
  },
  whale: {
    parts: [{ poly: [[18, 15], [23, 8], [20, 9], [17, 13]] }, { poly: [[19, 14], [23, 13], [24, 16], [20, 16]] }, { e: [10.5, 14, 9.5, 6] }, { p: [[7, 6], [7, 5], [6, 4], [8, 4], [5, 5], [9, 5]], c: 'o' }, { r: [9, 17, 4, 1], c: '+' }],
    shine: [5, 10],
    eyes: [[4, 14]],
  },
  starfish: {
    parts: [{ poly: star(12, 12.6, 11, 4.8) }, { p: [[12, 5], [5, 11], [18, 11], [8, 19], [15, 19]], c: 'o' }],
    shine: [10, 9],
    eyes: [[10, 12], [13, 12]],
  },
  crab: {
    parts: [
      { e: [4.5, 8, 2.6, 2.6] }, { e: [19.5, 8, 2.6, 2.6] }, { p: [[4, 7], [19, 7]], c: 'e' }, { r: [5, 10, 2, 3] }, { r: [17, 10, 2, 3] },
      { p: [[5, 17], [4, 18], [7, 18], [6, 19], [18, 17], [19, 18], [16, 18], [17, 19], [3, 15], [2, 16], [20, 15], [21, 16]] },
      { r: [9, 8, 1, 3] }, { r: [14, 8, 1, 3] }, { e: [12, 14, 7.5, 4.5] },
    ],
    shine: [7, 12],
    eyes: [[9, 7], [14, 7]],
  },
  jelly: {
    parts: [
      { p: [[5, 12], [5, 13], [4, 14], [4, 15], [5, 16], [5, 17], [4, 18], [9, 12], [9, 13], [10, 14], [10, 15], [9, 16], [9, 17], [10, 18], [10, 19], [9, 20], [14, 12], [14, 13], [13, 14], [13, 15], [14, 16], [14, 17], [13, 18], [13, 19], [14, 20], [18, 12], [18, 13], [19, 14], [19, 15], [18, 16], [18, 17], [19, 18]], c: '+' },
      { e: [12, 10, 10, 6.5], maxY: 9 }, { r: [2, 10, 20, 1], c: 'o' },
      { p: [[3, 11], [4, 11], [7, 11], [8, 11], [11, 11], [12, 11], [15, 11], [16, 11], [19, 11], [20, 11]] },
    ],
    shine: [6, 5],
    eyes: [[9, 7], [14, 7]],
  },
  turtle: {
    parts: [{ e: [5, 13, 3, 2.8], c: 'o' }, { r: [8, 16, 3, 3], c: 'o' }, { r: [16, 16, 3, 3], c: 'o' }, { p: [[21, 14], [22, 15]], c: 'o' }, { e: [14, 11.5, 7.5, 5.5] }, { p: [[11, 9], [14, 8], [17, 10], [12, 12], [15, 12], [18, 13], [13, 14]], c: '+' }],
    shine: [9, 8],
    eyes: [[3, 12]],
  },
  puffer: {
    parts: [{ p: [[11, 4], [12, 4], [11, 19], [12, 19], [4, 11], [4, 12], [19, 11], [19, 12], [6, 6], [17, 6], [6, 17], [17, 17], [8, 4], [15, 4], [4, 8], [19, 8], [4, 15], [19, 15], [8, 19], [15, 19]] }, { e: [12, 12, 7, 7] }],
    shine: [8, 8],
    eyes: [[9, 11], [14, 11]],
  },
  shark: {
    parts: [{ poly: [[18, 13], [24, 6], [22, 13], [24, 18]] }, { poly: [[9, 9], [14, 3], [15, 9]] }, { e: [11.5, 13, 10, 4.5] }, { poly: [[10, 15], [13, 20], [15, 15]], c: '+' }, { p: [[5, 15], [6, 15], [7, 15]], c: 'o' }],
    shine: [6, 10],
    eyes: [[5, 12]],
  },
  ray: {
    parts: [{ p: [[12, 17], [12, 18], [13, 19], [13, 20], [12, 21], [11, 22]], c: '+' }, { poly: [[12, 4], [23, 12], [12, 17.5], [1, 12]] }],
    shine: [9, 9],
    eyes: [[10, 10], [13, 10]],
  },
}

const within = (pts: Point[], px: number, py: number) => {
  let odd = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]
    const [xj, yj] = pts[j]
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) odd = !odd
  }
  return odd
}

function animal(spec: Spec) {
  const m = new Map<string, Tone>()
  const put = (x: number, y: number, c: Tone) => m.set(`${x},${y}`, c)
  for (const part of spec.parts) {
    const c = part.c ?? '#'
    for (const [x, y] of part.p ?? []) put(x, y, c)
    if (part.r) for (let y = part.r[1]; y < part.r[1] + part.r[3]; y++) for (let x = part.r[0]; x < part.r[0] + part.r[2]; x++) put(x, y, c)
    for (let y = -2; y < 26; y++)
      for (let x = -2; x < 26; x++) {
        const e = part.e
        if (e && ((x + 0.5 - e[0]) / e[2]) ** 2 + ((y + 0.5 - e[1]) / e[3]) ** 2 <= 1 && y <= (part.maxY ?? 99)) put(x, y, c)
        if (part.poly && within(part.poly, x + 0.5, y + 0.5)) put(x, y, c)
      }
  }
  // A shaded edge along the bottom right of whatever is in the main colour.
  for (const [at, c] of [...m]) {
    const [x, y] = at.split(',').map(Number)
    if (c === '#' && !m.has(`${x + 1},${y + 1}`)) put(x, y, '+')
  }
  const [sx, sy] = spec.shine
  put(sx, sy, 'o')
  put(sx + 1, sy, 'o')
  put(sx, sy + 1, 'o')
  return { m, eyes: spec.eyes }
}

/** Blot himself: a round head and six arms that curl back up at the ends. */
function lead() {
  const C = 12
  const [rx, ry, cy, gap] = [6.5, 6.5, 8, 2]
  // Each arm is a path of [blocks out from the middle, rows below the head], drawn on both sides.
  // prettier-ignore
  const arms: Point[][] = [
    [[5, 0], [6, 1], [7, 2], [8, 2], [9, 1], [10, 0], [10, -1], [9, -2]],
    [[3, 0], [3, 1], [4, 2], [5, 3], [6, 4], [7, 4], [8, 3]],
    [[1, 0], [1, 1], [1, 2], [1, 3], [0, 4]],
  ]
  const m = new Map<string, Tone>()
  const put = (x: number, y: number, c: Tone) => m.set(`${x},${y}`, c)
  const both = (dx: number, y: number, c: Tone) => {
    put(C - 1 - dx, y, c)
    put(C + dx, y, c)
  }
  const base = Math.round(cy + ry) - 1
  arms.forEach((path, a) =>
    path.forEach(([dx, dy], i) => {
      const c: Tone = a % 2 ? '+' : '#'
      both(dx, base + dy, c)
      if (i < 3 && dx > 0) both(dx - 1, base + dy, c)
    }),
  )
  const inside = (x: number, y: number) => ((x - C) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) if (inside(x + 0.5, y + 0.5)) put(x, y, inside(x + 1.9, y + 1.9) ? '#' : '+')
  const hx = Math.round(C - rx * 0.55)
  const hy = Math.round(cy - ry * 0.62)
  put(hx, hy, 'o')
  put(hx + 1, hy, 'o')
  put(hx, hy + 1, 'o')
  const eyes: Point[] = [
    [C - 1 - gap, cy + 1],
    [C + gap, cy + 1],
  ]
  return { m, eyes }
}

/** Fit a drawing into the smallest square that holds it, with room above to hop and below to settle. */
function fit({ m, eyes }: { m: Map<string, Tone>; eyes: Point[] }): Sprite {
  const at = [...m].map(([k, c]) => [...k.split(',').map(Number), c] as [number, number, Tone])
  const xs = at.map(([x]) => x)
  const ys = at.map(([, y]) => y)
  const [w, h] = [Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1]
  const side = Math.max(w, h) + 3
  const x0 = Math.min(...xs) - Math.floor((side - w) / 2)
  const y0 = Math.min(...ys) - Math.ceil((side - h) / 2)
  return { side, cells: at.map(([x, y, c]) => [x - x0, y - y0, c]), eyes: eyes.map(([x, y]) => [x - x0, y - y0]) }
}

const sprites = new Map<Kind, Sprite>()
const spriteOf = (kind: Kind) => {
  if (!sprites.has(kind)) sprites.set(kind, fit(kind === 'blot' ? lead() : animal(SPECS[kind])))
  return sprites.get(kind)!
}
/** How many blocks wide and tall the drawing of this one is. */
export const sideOf = (kind: Kind) => spriteOf(kind).side

/** Draw one frame. `tick` advances about seven times a second. */
export function drawBlot(mood: Mood, tick: number, look: Look = { x: 0, y: 0 }, kind: Kind = 'blot'): Tone[][] {
  const { side, cells, eyes } = spriteOf(kind)
  const grid: Tone[][] = Array.from({ length: side }, () => Array<Tone>(side).fill('.'))
  const put = (x: number, y: number, tone: Tone) => {
    if (x >= 0 && x < side && y >= 0 && y < side) grid[y][x] = tone
  }
  // Happy hops: up, up, land, then a rest. Otherwise it settles a block now and then, sooner while it works.
  const busy = mood === 'thinking' || mood === 'writing'
  const hop = mood === 'happy' ? ([0, 1, 2, 1][tick % 14] ?? 0) : 0
  const settle = mood === 'happy' ? 0 : mood === 'asleep' ? +(tick % 16 < 8) : busy ? +(tick % 8 < 4) : +(tick % 18 < 4)
  const dy = settle - hop
  for (const [x, y, c] of cells) put(x, y + dy, c)

  const blink = mood === 'asleep' || (mood !== 'happy' && [0, 31].includes(tick % 46))
  // Only Blot looks around: his eyes sit far enough inside his head to move.
  const gaze: Look =
    kind !== 'blot'
      ? { x: 0, y: 0 }
      : mood === 'thinking'
        ? { x: tick % 24 < 12 ? 1 : -1, y: -1 }
        : mood === 'writing'
          ? { x: 0, y: 1 }
          : look
  for (const [x, y] of eyes) {
    const top = y + dy
    if (mood === 'happy' && eyes.length > 1) {
      put(x, top, 'e')
      put(x - 1, top + 1, 'e')
      put(x + 1, top + 1, 'e')
    } else if (mood === 'happy') put(x, top, 'e')
    else if (blink) put(x, top + 1, 'e')
    else {
      put(x + gaze.x, top + gaze.y, 'e')
      put(x + gaze.x, top + gaze.y + 1, 'e')
    }
  }
  // A little ink, let out while he writes.
  if (kind === 'blot' && mood === 'writing') {
    const puff = tick % 6
    put(1, 9 - (puff % 3), '+')
    if (puff > 2) put(2, 6, '+')
  }
  return grid
}

export function tonePath(grid: Tone[][], tones: Tone[]): string {
  let d = ''
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!tones.includes(row[x])) continue
      const start = x
      while (x + 1 < row.length && tones.includes(row[x + 1])) x++
      d += `M${start} ${y}h${x - start + 1}v1h-${x - start + 1}z`
    }
  })
  return d
}
