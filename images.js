// Resize on demand. Keep only the current working set of decoded photos.
async function resize(blob, size) {
  if (blob.type === 'image/svg+xml') return blob
  const bitmap = await createImageBitmap(blob)
  try {
    const ratio = size / Math.max(bitmap.width, bitmap.height)
    if (ratio >= 1) return blob
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const result = await new Promise((resolve) =>
      canvas.toBlob(resolve, blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9),
    )
    canvas.width = canvas.height = 1
    return result || blob
  } finally {
    bitmap.close()
  }
}

export function photos(world, doc) {
  const origin = world.getBoundingClientRect()
  const items = []
  for (const node of world.querySelectorAll('image,img')) {
    const attr =
      node.getAttributeNode('xlink:href') ||
      node.getAttributeNode('href') ||
      node.getAttributeNode('src')
    const match = attr?.value.match(/#folio-(\d+)$/)
    if (!match) continue
    const r = node.getBoundingClientRect()
    items.push({
      attr,
      original: attr.value,
      id: Number(match[1]),
      x: r.left - origin.left,
      y: r.top - origin.top,
      w: r.width,
      h: r.height,
    })
  }
  let pending = [],
    busy = 0,
    stopped = false
  function clear(item) {
    if (item.url) {
      item.attr.value = item.original
      URL.revokeObjectURL(item.url)
      item.url = null
    }
  }
  async function process(item) {
    busy++
    item.loading = true
    const size = item.target
    try {
      const { blob, ready } = await doc.image(item.id, size)
      if (!item.target || stopped) return
      const scaled = ready ? blob : await resize(blob, size).catch(() => blob)
      if (stopped || !item.target) return
      clear(item)
      item.url = URL.createObjectURL(scaled)
      item.attr.value = item.url
      item.size = size
    } catch {
      item.failed = true
    } finally {
      item.loading = false
      busy--
      if (!stopped) {
        if (!item.failed && item.target && item.target !== size) pending.push(item)
        pump()
      }
    }
  }
  function pump() {
    while (pending.length && busy < 2) process(pending.shift())
  }
  return {
    update({ x, y, z }, width, height) {
      const visible = []
      for (const item of items) {
        const l = x + item.x * z,
          t = y + item.y * z,
          w = item.w * z,
          h = item.h * z
        if (l > width + 80 || t > height + 80 || l + w < -80 || t + h < -80 || Math.max(w, h) < 2) {
          item.target = 0
          clear(item)
        } else {
          item.distance = Math.hypot(l + w / 2 - width / 2, t + h / 2 - height / 2)
          visible.push(item)
        }
      }
      visible.sort((a, b) => a.distance - b.distance)
      // Budget roughly 16 million pixels, with power-of-two resolution tiers.
      const limit = Math.max(
        32,
        Math.min(4096, 2 ** Math.floor(Math.log2(4096 / Math.sqrt(visible.length)))),
      )
      pending = []
      for (const item of visible) {
        const pixels = Math.max(item.w, item.h) * z * Math.min(devicePixelRatio, 3)
        item.target = Math.min(limit, Math.max(32, 2 ** Math.ceil(Math.log2(pixels))))
        if (!item.loading && !item.failed && (!item.url || item.size !== item.target))
          pending.push(item)
      }
      pump()
    },
    close() {
      stopped = true
      items.forEach(clear)
    },
  }
}
