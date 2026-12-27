import { screenshotCrop } from './photoCrop'
export interface LoadedImage {
  canvas: HTMLCanvasElement
  w: number
  h: number
}

/** Decode a photo, respect EXIF orientation, downscale so the long side <= max. */
export async function loadPhoto(file: Blob, max = 2048): Promise<LoadedImage> {
  let bmp: ImageBitmap | HTMLImageElement
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
  } catch {
    bmp = await blobToImg(file)
  }
  const sw = 'naturalWidth' in bmp ? bmp.naturalWidth : bmp.width
  const sh = 'naturalHeight' in bmp ? bmp.naturalHeight : bmp.height
  const s = Math.min(1, max / Math.max(sw, sh))
  const w = Math.round(sw * s)
  const h = Math.round(sh * s)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, w, h)
  if ('close' in bmp) bmp.close()
  const crop = screenshotCrop(ctx.getImageData(0, 0, w, h).data, w, h)
  if (crop.method !== 'none') {
    const c = document.createElement('canvas'); c.width = crop.w; c.height = crop.h
    c.getContext('2d')!.drawImage(canvas, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h)
    return { canvas: c, w: crop.w, h: crop.h }
  }
  return { canvas, w, h }
}

export function blobToImg(b: Blob): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(b)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      res(img)
    }
    img.onerror = (e) => {
      URL.revokeObjectURL(url)
      rej(e)
    }
    img.src = url
  })
}

export function canvasToBlob(c: HTMLCanvasElement, type = 'image/jpeg', q = 0.9): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), type, q))
}

export function scaledCopy(src: CanvasImageSource & { width: number; height: number }, max: number) {
  const s = Math.min(1, max / Math.max(src.width, src.height))
  const c = document.createElement('canvas')
  c.width = Math.round(src.width * s)
  c.height = Math.round(src.height * s)
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, 0, 0, c.width, c.height)
  return c
}
