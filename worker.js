// Keep large payloads and base64 conversions off the UI thread.
let pages,
  images,
  cachedBytes = 0,
  generation = 0
const data =
  /data:image\/(png|jpe?g|gif|webp|avif|bmp|svg\+xml)(?:;base64)?,([a-z0-9+/]{8,}={0,2})/gi
function extract(xml) {
  return xml.replace(data, (_, type, body) => {
    const index = images.push({ type, body }) - 1
    return 'data:image/gif,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=#folio-' + index
  })
}
async function inflate(text) {
  const bytes = decode(text)
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return decodeURIComponent(await new Response(stream).text())
}
async function run({ file, page, image, size }) {
  if (file) {
    const xml = (
      file instanceof ArrayBuffer ? new TextDecoder().decode(file) : await file.text()
    ).trim()
    if (/<!DOCTYPE/i.test(xml)) throw Error()
    pages = []
    const names = []
    if (/<mxfile\b/.test(xml)) {
      for (const match of xml.matchAll(/<diagram\b([^>]*)>([\s\S]*?)<\/diagram\s*>/g)) {
        names.push(match[1].match(/\bname=(["'])(.*?)\1/)?.[2] || 'Pagina ' + (pages.length + 1))
        pages.push(match[2].trim())
      }
    } else if (/<mxGraphModel\b/.test(xml)) {
      pages.push(xml)
      names.push('Pagina 1')
    }
    if (!pages.length) throw Error()
    return names
  }
  if (page != null) {
    const current = ++generation
    cachedBytes = 0
    images = []
    let xml = pages[page]
    if (xml.startsWith('<![CDATA[')) xml = xml.slice(9, -3).trim()
    if (!xml.startsWith('<')) xml = await inflate(xml)
    if (generation !== current) throw Error()
    return extract(xml)
  }
  const entry = images[image]
  if (entry?.thumb && entry.size === size) return { blob: entry.thumb, ready: true }
  const { type, body } = entry
  const bytes = decode(body)
  const blob = new Blob([bytes], { type: 'image/' + type })
  if (type === 'svg+xml') return { blob, ready: true }
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined')
    return { blob }
  let bitmap, canvas
  try {
    bitmap = await createImageBitmap(blob)
    const scale = size / Math.max(bitmap.width, bitmap.height)
    if (scale >= 1) return { blob, ready: true }
    canvas = new OffscreenCanvas(
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)),
    )
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const result = await canvas.convertToBlob({
      type: blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png',
      quality: 0.9,
    })
    // Reuse small overview images when zooming back out.
    if (size <= 256 && cachedBytes + result.size <= 12 * 1024 * 1024) {
      cachedBytes += result.size - (entry.thumb?.size || 0)
      entry.thumb = result
      entry.size = size
    }
    return { blob: result, ready: true }
  } catch {
    return { blob }
  } finally {
    bitmap?.close()
    if (canvas) canvas.width = canvas.height = 1
  }
}
onmessage = async ({ data }) => {
  try {
    postMessage({ id: data.id, result: await run(data) })
  } catch {
    postMessage({ id: data.id, error: true })
  }
}
function decode(body) {
  const raw = atob(body)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}
