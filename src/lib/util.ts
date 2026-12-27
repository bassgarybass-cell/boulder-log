export const uid = () =>
  (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '').slice(0, 16)

export function todayStr(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function angleLabel(a: number) {
  if (a > 0) return `${a}° 仰角`
  if (a < 0) return `${Math.abs(a)}° 斜板`
  return '0° 垂直'
}

export function fmtDate(s: string) {
  const [y, m, d] = s.split('-')
  return `${y}.${m}.${d}`
}

export const perf: Record<string, number[]> = ((globalThis as any).__perf ??= {})
export function mark(name: string, ms: number) {
  ;(perf[name] ??= []).push(Math.round(ms))
  console.info(`[perf] ${name}: ${Math.round(ms)}ms`)
}
