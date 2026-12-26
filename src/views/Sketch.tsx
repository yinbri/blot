import type { SketchKind } from '@/lib/store'

export const SKETCH_SIZE: Record<SketchKind, [number, number]> = {
  thread: [240, 150],
  cards: [240, 150],
  form: [240, 150],
  halftone: [240, 240],
  rings: [240, 200],
  waves: [240, 300],
  poster: [240, 320],
  stairs: [240, 260],
  letters: [240, 180],
  faces: [240, 320],
}
/** These are printed white on black, so the grid isn't all one tone. */
const INKED: SketchKind[] = ['poster', 'halftone', 'faces', 'stairs']

const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const wave = (row: number, thick: number) => {
  const at = (x: number) => 26 + row * 18 + Math.sin(x / 34 + row * 0.42) * 9
  const top = range(25).map((i) => `${i * 10},${(at(i * 10) - thick * (0.4 + Math.sin((i / 24) * Math.PI))).toFixed(1)}`)
  const under = range(25)
    .reverse()
    .map((i) => `${i * 10},${(at(i * 10) + thick * (0.4 + Math.sin((i / 24) * Math.PI))).toFixed(1)}`)
  return [...top, ...under].join(' ')
}
const MOUTHS = ['M-7 0h14', 'M-7-2q7 8 14 0', 'M-7 3q7-8 14 0', 'M-3 0h6', 'M-8 1l4-4 4 4 4-4 4 4', 'M-4-2h8v6h-8z']

/** Small original drawings that stand in for screenshots on the example board. */
export function Sketch({ kind }: { kind: SketchKind }) {
  const line = (x: number, y: number, w: number, o = 0.22) => <rect x={x} y={y} width={w} height="5" rx="2.5" opacity={o} />
  const [w, h] = SKETCH_SIZE[kind]
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="sketch" data-inked={INKED.includes(kind) || undefined} fill="currentColor" aria-hidden>
      {kind === 'thread' && (
        <>
          <rect x="128" y="18" width="92" height="22" rx="11" />
          {line(20, 56, 150)}
          {line(20, 68, 172)}
          {line(20, 80, 96)}
          <rect x="20.5" y="110.5" width="199" height="24" rx="12" fill="none" stroke="currentColor" />
          <circle cx="207" cy="122.5" r="7" />
        </>
      )}
      {kind === 'cards' && (
        <>
          {line(20, 20, 120)}
          {[20, 90, 160].map((x, i) => (
            <g key={x}>
              <rect x={x + 0.5} y="40.5" width="59" height="90" rx="7" fill={i === 1 ? 'currentColor' : 'none'} stroke="currentColor" />
              <g fill={i === 1 ? 'var(--background)' : 'currentColor'}>
                <rect x={x + 10} y="52" width="18" height="18" rx="4" />
                {line(x + 10, 82, 38, i === 1 ? 0.9 : 0.4)}
                {line(x + 10, 94, 30, i === 1 ? 0.5 : 0.2)}
                {line(x + 10, 106, 34, i === 1 ? 0.5 : 0.2)}
              </g>
            </g>
          ))}
        </>
      )}
      {kind === 'form' && (
        <>
          {line(20, 20, 130, 0.5)}
          {[40, 66, 92].map((y, i) => (
            <g key={y}>
              <rect x="20.5" y={y + 0.5} width="199" height="19" rx="6" fill="none" stroke="currentColor" opacity={i === 1 ? 1 : 0.35} />
              {line(44, y + 7.5, [90, 116, 72][i], i === 1 ? 1 : 0.3)}
              <rect x="28.5" y={y + 6} width="8" height="8" rx="2" opacity={i === 1 ? 1 : 0.25} />
            </g>
          ))}
          <rect x="168" y="122" width="52" height="18" rx="6" />
        </>
      )}
      {kind === 'halftone' &&
        range(256).map((i) => {
          const x = (i % 16) * 15 + 7.5
          const y = Math.floor(i / 16) * 15 + 7.5
          return <circle key={i} cx={x} cy={y} r={Math.max(0.6, 8.4 - Math.hypot(x - 84, y - 150) / 19)} />
        })}
      {kind === 'rings' && (
        <g fill="none" stroke="currentColor">
          {range(11).map((i) => (
            <circle key={i} cx={120 + i * 3.4} cy="100" r={8 + i * 8} strokeWidth={6 - i * 0.48} />
          ))}
        </g>
      )}
      {kind === 'waves' && range(15).map((i) => <polygon key={i} points={wave(i, 0.8 + i * 0.42)} />)}
      {kind === 'poster' && (
        <>
          <path d="M240 24v160a80 80 0 0 1 0-160z" />
          <circle cx="92" cy="104" r="68" />
          <g fontSize="50" fontWeight="600" letterSpacing="-3.2">
            <text x="16" y="222">
              Show
            </text>
            <text x="16" y="264">
              the thing
            </text>
          </g>
          <g fontSize="8" fontFamily="var(--font-mono)">
            <text x="19" y="300">
              THEN EXPLAIN IT
            </text>
            <text x="222" y="300" textAnchor="end">
              NO. 7
            </text>
          </g>
        </>
      )}
      {kind === 'stairs' &&
        range(6).map((i) => <rect key={i} x={i * 40} y={220 - i * 40} width="40" height={40 + i * 40} opacity={i % 2 ? 1 : 0.45} />)}
      {kind === 'letters' && (
        <>
          <text x="10" y="134" fontSize="152" fontWeight="500" letterSpacing="-11">
            Aa
          </text>
          <text x="18" y="164" fontSize="8" fontFamily="var(--font-mono)">
            SEMIBOLD
          </text>
          <text x="222" y="164" fontSize="8" fontFamily="var(--font-mono)" textAnchor="end">
            152 / 134
          </text>
        </>
      )}
      {kind === 'faces' &&
        range(12).map((i) => (
          <g key={i} transform={`translate(${48 + (i % 3) * 72} ${49 + Math.floor(i / 3) * 74})`}>
            <path d="M-20-16h4v-4h32v4h4v32h-4v4h-32v-4h-4z" />
            <g fill="var(--sketch-paper)">
              <rect x="-11" y={i % 4 === 1 ? -4 : -9} width="6" height={i % 4 === 1 ? 3 : 9} />
              <rect x="5" y={i % 5 === 3 ? -4 : -9} width="6" height={i % 5 === 3 ? 3 : 9} />
            </g>
            <path
              d={MOUTHS[(i * 5 + Math.floor(i / 6)) % 6]}
              transform="translate(0 9)"
              fill="none"
              stroke="var(--sketch-paper)"
              strokeWidth="3"
            />
          </g>
        ))}
    </svg>
  )
}
