/** Photos are deliberately tiny: a 720px JPEG that stays under ~120 KB. */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024
const TARGET_BYTES = 120 * 1024

export async function compressImage(file: File, maxSize = 720, quality = 0.7): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('That file is not an image.')
  if (file.size > MAX_SOURCE_BYTES) throw new Error('That photo is too big — pick one under 25 MB.')

  const bitmap = await loadBitmap(file)
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not process that image.')
  ctx.drawImage(bitmap, 0, 0, width, height)
  if ('close' in bitmap) bitmap.close()

  let blob = await canvasToJpeg(canvas, quality)
  let attempt = quality
  // Keep shrinking the quality until the file is genuinely small.
  while (blob.size > TARGET_BYTES && attempt > 0.4) {
    attempt = Math.round((attempt - 0.1) * 10) / 10
    const next = await canvasToJpeg(canvas, attempt)
    if (next.size >= blob.size) break
    blob = next
  }
  return blob
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not process that image.'))),
      'image/jpeg',
      quality,
    )
  })
}

async function loadBitmap(file: File): Promise<ImageBitmap> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file)
    } catch {
      /* fall through to the <img> path */
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Could not read that image.'))
      img.src = url
    })
    return await createImageBitmap(img)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read that image.'))
    reader.readAsDataURL(blob)
  })
}

/** A lightweight photo stand-in for demo items: a soft gradient with the item's emoji. */
export function emojiArt(emoji: string, from: string, to: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/>
    </linearGradient></defs>
    <rect width="200" height="200" fill="url(#g)"/>
    <circle cx="100" cy="86" r="58" fill="rgba(255,255,255,0.30)"/>
    <text x="100" y="112" font-size="72" text-anchor="middle" dominant-baseline="middle">${emoji}</text>
    <text x="100" y="170" font-size="13" font-family="ui-sans-serif,system-ui" fill="rgba(0,0,0,0.28)" text-anchor="middle">photo</text>
  </svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/**
 * Turns what people paste into a usable image URL. Accepts a direct image
 * address, a bare host/path, or a Google Images result page (its `imgurl`
 * parameter points at the actual picture).
 */
export function resolveImageLink(input: string): string | null {
  let raw = input.trim()
  if (!raw) return null
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`

  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null

  const host = url.hostname.replace(/^www\./i, '')
  const isGoogle = /(^|\.)google\.[a-z.]+$/i.test(host)
  if (isGoogle && url.pathname.endsWith('/imgres')) {
    const target = url.searchParams.get('imgurl')
    if (target) {
      try {
        const decoded = new URL(target)
        if (decoded.protocol === 'http:' || decoded.protocol === 'https:') return decoded.toString()
      } catch {
        /* fall back to the original URL */
      }
    }
  }
  return url.toString()
}

/** Resolves once the browser can actually display the image. */
export function canLoadImage(url: string, timeoutMs = 8000): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image()
    image.referrerPolicy = 'no-referrer'
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(ok)
    }
    const timer = window.setTimeout(() => finish(false), timeoutMs)
    image.onload = () => finish(image.naturalWidth > 0)
    image.onerror = () => finish(false)
    image.src = url
  })
}
