/** Up to five colours that cover the most of a picture, most common first. */
export function palette(source: CanvasImageSource): string[] {
  const n = 48
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return []
  // No smoothing: blended edges would add colours the picture doesn't have.
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(source, 0, 0, n, n)
  const { data } = ctx.getImageData(0, 0, n, n)
  const bins = new Map<number, [number, number, number, number]>()
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4)
    const bin = bins.get(key) ?? [0, 0, 0, 0]
    for (const c of [0, 1, 2]) bin[c] += data[i + c]
    bin[3]++
    bins.set(key, bin)
  }
  const found: number[][] = []
  for (const [r, g, b, count] of [...bins.values()].sort((a, z) => z[3] - a[3])) {
    const rgb = [r, g, b].map((v) => Math.round(v / count))
    if (found.every((f) => Math.hypot(...f.map((v, i) => v - rgb[i])) > 48)) found.push(rgb)
    if (found.length === 5) break
  }
  return found.map((rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`)
}

/** A plain word for a colour, so "blue" finds blue pictures. */
export function colorName(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (l < 0.12) return 'black'
  if (d < 0.09) return l > 0.9 ? 'white' : 'grey gray'
  const h = (60 * (max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360
  if (h < 14 || h >= 345) return l > 0.72 ? 'pink' : 'red'
  if (h < 45) return l < 0.4 ? 'brown' : 'orange'
  if (h < 68) return 'yellow'
  if (h < 165) return 'green'
  if (h < 255) return 'blue'
  return h < 290 ? 'purple' : 'pink'
}

export type Picture = { src: string; size: [number, number]; colors: string[] }

export const readImage = async (file: File) => (await readPicture(file)).src

/** Shrinks a picture so notes stay quick to load and save. */
export async function readPicture(file: Blob): Promise<Picture> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return { src: canvas.toDataURL('image/webp', 0.85), size: [canvas.width, canvas.height], colors: palette(canvas) }
}

export function pickImage(): Promise<File | null> {
  return new Promise((done) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = () => done(input.files?.[0] ?? null)
    input.oncancel = () => done(null)
    input.click()
  })
}
