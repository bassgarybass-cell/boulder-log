export default function WallIcon({ angle, size = 28, color = '#e5e7eb' }: { angle: number; size?: number; color?: string }) {
  const a = (Math.max(-30, Math.min(80, angle)) * Math.PI) / 180
  const fx = 9, fy = 30, len = 26
  const tx = fx + Math.sin(a) * len, ty = fy - Math.cos(a) * len
  return (
    <svg width={size} height={size} viewBox="0 0 36 34" aria-hidden>
      <line x1={2} y1={fy} x2={34} y2={fy} stroke="rgba(255,255,255,.35)" strokeWidth={2} strokeLinecap="round" />
      <line x1={fx} y1={fy} x2={fx} y2={fy - len} stroke="rgba(255,255,255,.3)" strokeWidth={1.2} strokeDasharray="2 2.5" />
      <line x1={fx} y1={fy} x2={tx} y2={ty} stroke={color} strokeWidth={3.5} strokeLinecap="round" />
    </svg>
  )
}
