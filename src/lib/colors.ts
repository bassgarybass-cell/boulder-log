export type ColorKey = 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'pink' | 'black' | 'white' | 'grey'

export const COLOR_INFO: Record<ColorKey, { zh: string; hex: string; stroke: string }> = {
  red: { zh: '红', hex: '#ef4444', stroke: '#ff6b6b' },
  orange: { zh: '橙', hex: '#f97316', stroke: '#ffa34d' },
  yellow: { zh: '黄', hex: '#facc15', stroke: '#ffe14d' },
  green: { zh: '绿', hex: '#22c55e', stroke: '#4ade80' },
  teal: { zh: '青', hex: '#14b8a6', stroke: '#5eead4' },
  blue: { zh: '蓝', hex: '#3b82f6', stroke: '#6aa8ff' },
  purple: { zh: '紫', hex: '#a855f7', stroke: '#c58cff' },
  pink: { zh: '粉', hex: '#ec4899', stroke: '#ff7ab8' },
  black: { zh: '黑', hex: '#1f2430', stroke: '#ffffff' },
  white: { zh: '白', hex: '#f1f5f9', stroke: '#ffffff' },
  grey: { zh: '灰', hex: '#9ca3af', stroke: '#ffffff' },
}
export const COLOR_ORDER: ColorKey[] = ['green', 'purple', 'black', 'yellow', 'red', 'blue', 'white', 'pink', 'orange', 'teal', 'grey']

export function routeTitle(name: string | undefined, color?: ColorKey) {
  if (name && name.trim()) return name.trim()
  return color ? `${COLOR_INFO[color].zh}线` : '未命名线路'
}

/** readable text colour on top of a swatch */
export function onColor(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#0b0d10' : '#ffffff'
}

// ---- sRGB <-> Lab (D65)
const LIN = new Float32Array(256)
for (let i = 0; i < 256; i++) {
  const c = i / 255
  LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
export function rgb2lab(r: number, g: number, b: number): [number, number, number] {
  const R = LIN[r], G = LIN[g], B = LIN[b]
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047
  const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B
  const Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883
  const fy = f(Y)
  return [116 * fy - 16, 500 * (f(X) - fy), 200 * (fy - f(Z))]
}
export function lab2hex(L: number, a: number, b: number) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200
  const inv = (t: number) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787)
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883
  const lin = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z]
  const s = lin.map((c) => {
    c = Math.max(0, Math.min(1, c))
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))
  })
  return '#' + s.map((v) => v.toString(16).padStart(2, '0')).join('')
}

/** Name a hold colour from robust Lab. */
export function nameColor(L: number, a: number, b: number, wallL?: number): ColorKey {
  const C = Math.hypot(a, b)
  // dark colours have little chroma even when saturated; scale the threshold with L
  const achroma = C < Math.max(9, Math.min(16, L * 0.22))
  if (achroma) {
    if (L < 36) return 'black'
    // white vs grey relative to the wall: shaded white holds on a grey wall still read brighter than it
    if (wallL != null) return L > wallL + 4 || L > 80 ? 'white' : 'grey'
    return L > 70 ? 'white' : 'grey'
  }
  const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360
  if (h >= 335 || h < 20) return 'pink'
  if (h < 48) return L < 30 && C < 25 ? 'black' : 'red'
  if (h < 75) return 'orange'
  if (h < 110) return 'yellow'
  if (h < 170) return 'green'
  if (h < 235) return 'teal'
  if (h < 305) return 'blue'
  return 'purple'
}

/** perceptual distance tuned for hold colours: lightness matters less than hue/chroma */
export function holdDist(p: number[], q: number[]) {
  const dL = (p[0] - q[0]) * 0.55
  return Math.hypot(dL, p[1] - q[1], p[2] - q[2])
}

/** stroke colour for 'route' holds of a problem */
export const accentOf = (p: { color?: ColorKey }) => (p.color ? COLOR_INFO[p.color].stroke : undefined)
