export function documentReader() {
  const worker = new Worker('worker.js')
  let next = 0
  const requests = new Map()
  function request(params) {
    return new Promise((resolve, reject) => {
      requests.set(++next, { resolve, reject })
      worker.postMessage(
        { ...params, id: next },
        params.file instanceof ArrayBuffer ? [params.file] : [],
      )
    })
  }
  worker.onmessage = ({ data: { id, result, error } }) => {
    const promise = requests.get(id)
    requests.delete(id)
    if (error) promise.reject(Error('Formato non valido'))
    else promise.resolve(result)
  }
  function close() {
    worker.terminate()
    requests.forEach((p) => p.reject(Error('Documento chiuso')))
    requests.clear()
  }
  worker.onerror = close
  return {
    close,
    load: (file) => request({ file }),
    image: (image, size) => request({ image, size }),
    async page(page) {
      const xml = await request({ page })
      if (/<!DOCTYPE/i.test(xml)) throw Error()
      const doc = new DOMParser().parseFromString(xml, 'application/xml')
      if (doc.documentElement.nodeName !== 'mxGraphModel' || !doc.querySelector('root > mxCell'))
        throw Error()
      return doc.documentElement
    },
  }
}

// A compact vector overview. Never decode all photos for a library card.
export function thumbnail(model) {
  const boxes = []
  let x1 = Infinity,
    y1 = Infinity,
    x2 = -Infinity,
    y2 = -Infinity
  for (const cell of model.querySelectorAll('mxCell[vertex="1"]')) {
    const g = cell.querySelector('mxGeometry')
    if (!g) continue
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => Number(g.getAttribute(k)))
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue
    const style = cell.getAttribute('style') || ''
    const fill = style.match(/fillColor=(#[\da-f]{6})\b/i)?.[1] || '#c9deff'
    const stroke = style.match(/strokeColor=(#[\da-f]{6})\b/i)?.[1] || '#7198e8'
    boxes.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) * 0.1}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`,
    )
    x1 = Math.min(x, x1)
    y1 = Math.min(y, y1)
    x2 = Math.max(x + w, x2)
    y2 = Math.max(y + h, y2)
    if (boxes.length >= 800) break
  }
  if (!boxes.length) return 'sheets.svg'
  return (
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x1 - 10} ${y1 - 10} ${x2 - x1 + 20} ${y2 - y1 + 20}">${boxes.join('')}</svg>`,
    )
  )
}
