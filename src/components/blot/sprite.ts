/**
 * Blot: a drop of ink with legs. One drawing, a few poses, no image files.
 *
 *   # ink   + soft ink (shade)   o sheen   . empty
 */
const BODY = [
  '..........##..........',
  '..........###.........',
  '.........####.........',
  '........######........',
  '......##########......',
  '.....##oo########.....',
  '....##o###########....',
  '....#############+....',
  '....#############+....',
  '....#############+....',
  '....#############+....',
  '....############++....',
  '.....##########++.....',
  '......+++++++++++.....',
]
const TIP_LEFT = ['.........##...........', '........###...........']

export const WIDTH = 22
export const HEIGHT = 19
export type Mood = 'idle' | 'thinking' | 'writing' | 'happy' | 'asleep'
export type Tone = '#' | '+' | 'o' | 'e' | '.'

type Look = { x: -1 | 0 | 1; y: -1 | 0 | 1 }

const EYES = [7, 13]

/** Draw one frame. `tick` advances about seven times a second. */
export function drawBlot(mood: Mood, tick: number, look: Look = { x: 0, y: 0 }): Tone[][] {
  const grid: Tone[][] = Array.from({ length: HEIGHT }, () => Array<Tone>(WIDTH).fill('.'))
  const put = (x: number, y: number, tone: Tone) => {
    if (x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT) grid[y][x] = tone
  }

  // Happy hops: crouch, up, up, land. It then rests before the next one.
  const hop = mood === 'happy' ? ([0, 0, 2, 3, 2, 0][tick % 14] ?? 0) : 0
  const crouch = mood === 'happy' ? [1, 5].includes(tick % 14) : mood === 'asleep' ? tick % 16 < 10 : tick % 14 < 5
  const top = 3 - hop + (crouch ? 1 : 0)

  let rows = BODY
  if (mood === 'thinking' && tick % 6 < 3) rows = [...TIP_LEFT, ...BODY.slice(2)]
  if (crouch) rows = rows.filter((_, i) => i !== 9)
  rows.forEach((row, y) => [...row].forEach((c, x) => put(x, top + y, c as Tone)))

  // Legs. The feet stay on the ground while the body breathes.
  if (mood !== 'asleep') {
    const foot = 3 - hop + BODY.length
    for (const x of [7, 8, 13, 14]) {
      const lifted = mood === 'writing' && (tick % 8 < 4 ? x < 10 : x > 10)
      put(x, foot, '#')
      if (!lifted) put(x, foot + 1, '#')
    }
  }

  // Face.
  const eyeTop = top + 8
  const blink = mood === 'asleep' || (mood !== 'happy' && [0, 31].includes(tick % 46))
  for (const x of EYES) {
    if (mood === 'happy') {
      put(x - 1, eyeTop + 1, 'e')
      put(x, eyeTop, 'e')
      put(x + 1, eyeTop, 'e')
      put(x + 2, eyeTop + 1, 'e')
    } else if (blink) {
      put(x, eyeTop + 2, 'e')
      put(x + 1, eyeTop + 2, 'e')
    } else {
      const gaze: Look = mood === 'thinking' ? { x: tick % 24 < 12 ? 1 : -1, y: -1 } : mood === 'writing' ? { x: 1, y: 1 } : look
      // Solid eyes that slide as a pair; pupils would vanish into the ink.
      for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 2; dx++) put(x + dx + gaze.x, eyeTop + dy + Math.min(0, gaze.y), 'e')
    }
  }

  if (mood === 'thinking') {
    // Ink drops rise off the tip.
    const rise = tick % 8
    if (rise < 5) put(14, 4 - rise, '#')
    if (rise > 2) put(16, 7 - rise, '+')
  }
  if (mood === 'writing') {
    // A pencil, scribbling a line on the ground.
    const dx = tick % 4 < 2 ? 0 : 1
    put(17 + dx, 17, '#')
    for (let i = 0; i < 4; i++) {
      put(17 + dx + i, 16 - i, '#')
      put(18 + dx + i, 16 - i, '#')
    }
    for (let i = 0; i <= tick % 5; i++) put(17 + i, 18, '#')
  }
  if (mood === 'asleep') {
    const z = tick % 16
    if (z > 3)
      [
        [17, 3],
        [18, 3],
        [19, 3],
        [20, 3],
        [19, 4],
        [18, 5],
        [17, 6],
        [18, 6],
        [19, 6],
        [20, 6],
      ].forEach(([x, y]) => put(x, y - (z > 9 ? 1 : 0), '+'))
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
