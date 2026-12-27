import type { Pt } from './types'

/** 3x3 row-major homography */
export type Mat3 = number[]

/** Solve H such that H * [u,v,1] ~ [x,y,1] for 4 correspondences (from -> to). */
export function homography(from: Pt[], to: Pt[]): Mat3 {
  const A: number[][] = []
  for (let i = 0; i < 4; i++) {
    const [u, v] = from[i]
    const [x, y] = to[i]
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x])
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y, y])
  }
  // Gaussian elimination with partial pivoting on 8x9 augmented matrix
  const n = 8
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    if (Math.abs(A[p][c]) < 1e-12) throw new Error('degenerate quad')
    ;[A[c], A[p]] = [A[p], A[c]]
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = A[r][c] / A[c][c]
      if (f === 0) continue
      for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]
    }
  }
  const h = A.map((row, i) => row[n] / row[i])
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1]
}

export function applyH(H: Mat3, x: number, y: number): Pt {
  const w = H[6] * x + H[7] * y + H[8]
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]
}

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Quad given as [TL, TR, BR, BL]. Estimated rectified size. */
export function quadSize(q: Pt[]) {
  const w = Math.max(dist(q[0], q[1]), dist(q[3], q[2]))
  const h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]))
  return { w, h }
}

export function isConvex(q: Pt[]) {
  let sign = 0
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4]
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
    if (Math.abs(z) < 1e-6) return false
    const s = Math.sign(z)
    if (sign && s !== sign) return false
    sign = s
  }
  return true
}

// ---------------------------------------------------------------- WebGL warp

const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.0,1.0); }`
const FS = `precision highp float;
uniform sampler2D t; uniform mat3 H; uniform vec2 srcSize; uniform vec2 dstSize;
void main(){
  vec2 d = vec2(gl_FragCoord.x, dstSize.y - gl_FragCoord.y);
  vec3 s = H * vec3(d, 1.0);
  vec2 uv = (s.xy / s.z) / srcSize;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { gl_FragColor = vec4(0.04,0.05,0.06,1.0); return; }
  gl_FragColor = texture2D(t, uv);
}`

let glCache: { gl: WebGLRenderingContext; canvas: HTMLCanvasElement; prog: WebGLProgram } | null | undefined

function getGL() {
  if (glCache !== undefined) return glCache
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: false }) as WebGLRenderingContext | null
    if (!gl) return (glCache = null)
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader')
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS))
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link')
    gl.useProgram(prog)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    return (glCache = { gl, canvas, prog })
  } catch (e) {
    console.warn('WebGL warp unavailable', e)
    return (glCache = null)
  }
}

/** Mat3 row-major -> column-major for GL */
const toGL = (H: Mat3) => new Float32Array([H[0], H[3], H[6], H[1], H[4], H[7], H[2], H[5], H[8]])

function warpGL(src: HTMLCanvasElement, H: Mat3, w: number, h: number): HTMLCanvasElement | null {
  const g = getGL()
  if (!g) return null
  const { gl, canvas, prog } = g
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  if (src.width > max || src.height > max || w > max || h > max) return null
  canvas.width = w
  canvas.height = h
  gl.viewport(0, 0, w, h)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src)
  gl.uniformMatrix3fv(gl.getUniformLocation(prog, 'H'), false, toGL(H))
  gl.uniform2f(gl.getUniformLocation(prog, 'srcSize'), src.width, src.height)
  gl.uniform2f(gl.getUniformLocation(prog, 'dstSize'), w, h)
  gl.uniform1i(gl.getUniformLocation(prog, 't'), 0)
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  if (gl.getError() !== gl.NO_ERROR) return null
  return canvas
}

function warpJS(src: HTMLCanvasElement, H: Mat3, w: number, h: number): HTMLCanvasElement {
  const sw = src.width, sh = src.height
  const sd = src.getContext('2d')!.getImageData(0, 0, sw, sh).data
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const octx = out.getContext('2d')!
  const od = octx.createImageData(w, h)
  const o = od.data
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const X = x + 0.5, Y = y + 0.5
      const z = H[6] * X + H[7] * Y + H[8]
      const fx = (H[0] * X + H[1] * Y + H[2]) / z - 0.5
      const fy = (H[3] * X + H[4] * Y + H[5]) / z - 0.5
      const i = (y * w + x) * 4
      const x0 = Math.floor(fx), y0 = Math.floor(fy)
      if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) {
        o[i] = 10; o[i + 1] = 12; o[i + 2] = 16; o[i + 3] = 255
        continue
      }
      const ax = fx - x0, ay = fy - y0
      const p = (y0 * sw + x0) * 4, q = p + sw * 4
      for (let c = 0; c < 3; c++) {
        const top = sd[p + c] * (1 - ax) + sd[p + 4 + c] * ax
        const bot = sd[q + c] * (1 - ax) + sd[q + 4 + c] * ax
        o[i + c] = top * (1 - ay) + bot * ay
      }
      o[i + 3] = 255
    }
  }
  octx.putImageData(od, 0, 0)
  return out
}

export interface WarpResult {
  canvas: HTMLCanvasElement
  ms: number
  engine: 'webgl' | 'js'
  /** for split walls: y where the second panel starts */
  seams: number[]
}

/**
 * Rectify one quad [TL,TR,BR,BL], or two stacked quads when `mid` ([ML, MR]) is given.
 * Output long side capped at `max` px.
 */
export function rectify(src: HTMLCanvasElement, quad: Pt[], mid: Pt[] | null, max = 2048, forceJS = false): WarpResult {
  const t0 = performance.now()
  const panels: Pt[][] = mid ? [[quad[0], quad[1], mid[1], mid[0]], [mid[0], mid[1], quad[2], quad[3]]] : [quad]
  const sizes = panels.map(quadSize)
  let W = Math.max(...sizes.map((s) => s.w))
  let Hs = sizes.map((s) => s.h)
  let total = Hs.reduce((a, b) => a + b, 0)
  const s = Math.min(max / Math.max(W, total), 1.25)
  W = Math.max(16, Math.round(W * s))
  Hs = Hs.map((h) => Math.max(16, Math.round(h * s)))
  total = Hs.reduce((a, b) => a + b, 0)
  const out = document.createElement('canvas')
  out.width = W
  out.height = total
  const ctx = out.getContext('2d')!
  let y = 0
  let engine: 'webgl' | 'js' = 'webgl'
  const seams: number[] = []
  panels.forEach((q, i) => {
    const h = Hs[i]
    const H = homography([[0, 0], [W, 0], [W, h], [0, h]], q)
    let c = forceJS ? null : warpGL(src, H, W, h)
    if (!c) {
      engine = 'js'
      c = warpJS(src, H, W, h)
    }
    ctx.drawImage(c, 0, y)
    y += h
    if (i < panels.length - 1) seams.push(y)
  })
  return { canvas: out, ms: performance.now() - t0, engine, seams }
}

export function defaultQuad(w: number, h: number, inset = 0.08): Pt[] {
  const ix = w * inset, iy = h * inset
  return [[ix, iy], [w - ix, iy], [w - ix, h - iy], [ix, h - iy]]
}
