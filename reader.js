import { documentReader } from './document.js'
import { photos } from './images.js'

const $ = (s) => document.querySelector(s)
const stage = $('#stage'),
  world = $('#world'),
  reader = $('#reader'),
  pages = $('#pages select')
let engine,
  doc,
  graph,
  bounds,
  images,
  timer,
  frame,
  minZoom,
  version = 0
let view = { x: 0, y: 0, z: 1 }
const pointers = new Map()
const background = $('#background')
const themeKey = 'folio.blackBackground'
function setBackground(dark) {
  reader.classList.toggle('dark', dark)
  background.setAttribute('aria-pressed', String(dark))
  background.title = dark ? 'Ripristina sfondo originale' : 'Sfondo nero'
}
try {
  setBackground(localStorage.getItem(themeKey) === 'true')
} catch {
  // The switch still works when storage is disabled.
}
function toggleBackground(fail) {
  const dark = !reader.classList.contains('dark')
  setBackground(dark)
  try {
    localStorage.setItem(themeKey, String(dark))
  } catch {
    // Keep the choice for the current session.
  }
  // Older Safari versions need draw.io to resolve adaptive colors at render time.
  if (graph && !mxUtils.lightDarkColorSupported) render(true).catch(fail)
}
function loadEngine() {
  if (!engine)
    engine = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'vendor/viewer.js'
      script.onload = resolve
      script.onerror = () => {
        engine = null
        reject(Error())
      }
      document.head.append(script)
    })
  return engine
}

// Decode the diagram data only, without invoking codecs named by the input.
function decode(model) {
  const cells = new Map(),
    links = []
  function point(el) {
    return new mxPoint(+el.getAttribute('x'), +el.getAttribute('y'))
  }
  for (const wrapper of model.querySelector('root').children) {
    const el = wrapper.tagName === 'mxCell' ? wrapper : wrapper.querySelector('mxCell')
    if (!el) continue
    const id = wrapper.getAttribute('id') || el.getAttribute('id')
    if (!id || id in Object.prototype || cells.has(id)) throw Error()
    let value = el.getAttribute('value') || ''
    if (wrapper !== el) value = wrapper.cloneNode(false)
    const cell = new mxCell(value, null, el.getAttribute('style') || '')
    cell.setId(id)
    cell.vertex = el.getAttribute('vertex') === '1'
    cell.edge = el.getAttribute('edge') === '1'
    cell.visible = el.getAttribute('visible') !== '0'
    cell.collapsed = el.getAttribute('collapsed') === '1'
    const g = el.querySelector('mxGeometry')
    if (g) {
      const geo = new mxGeometry(...['x', 'y', 'width', 'height'].map((a) => +g.getAttribute(a)))
      geo.relative = g.getAttribute('relative') === '1'
      for (const child of g.children) {
        const key = child.getAttribute('as')
        if (['sourcePoint', 'targetPoint', 'offset'].includes(key)) geo[key] = point(child)
        if (key === 'points') geo.points = Array.from(child.children, point)
      }
      cell.geometry = geo
    }
    cells.set(id, cell)
    links.push({
      cell,
      parent: el.getAttribute('parent'),
      source: el.getAttribute('source'),
      target: el.getAttribute('target'),
    })
  }
  for (const { cell, parent, source, target } of links) {
    const container = cells.get(parent)
    for (let ancestor = container; ancestor; ancestor = ancestor.parent)
      if (ancestor === cell) throw Error()
    container?.insert(cell)
    cells.get(source)?.insertEdge(cell, true)
    cells.get(target)?.insertEdge(cell, false)
  }
  return links.find((link) => !link.parent).cell
}
function draw() {
  frame = 0
  const { x, y, z } = view
  world.style.transform = `translate3d(${x}px,${y}px,0) scale(${z})`
  $('#zoom').textContent = Number((z * 100).toFixed(z < 0.1 ? 1 : 0)) + '%'
  if (!timer)
    timer = setTimeout(() => {
      timer = 0
      images?.update(view, stage.clientWidth, stage.clientHeight)
    }, 100)
}
function schedule() {
  if (!frame) frame = requestAnimationFrame(draw)
}
function fit() {
  if (!bounds) return
  const top = reader.classList.contains('focus') ? 0 : $('#reader header').offsetHeight
  const bottom = reader.classList.contains('focus')
    ? 0
    : stage.clientHeight - $('.controls').offsetTop
  const w = stage.clientWidth,
    h = stage.clientHeight - top - bottom
  const z = Math.min(
    2,
    (w - 36) / Math.max(1, bounds.width),
    Math.max(1, h - 36) / Math.max(1, bounds.height),
  )
  minZoom = Math.min(0.1, z / 2)
  view = { x: w / 2 - z * bounds.getCenterX(), y: top + h / 2 - z * bounds.getCenterY(), z }
  schedule()
}
function move(factor, x = stage.clientWidth / 2, y = stage.clientHeight / 2, dx = 0, dy = 0) {
  if (!bounds) return
  const z = Math.min(32, Math.max(minZoom, view.z * factor))
  view = { x: x + dx - ((x - view.x) * z) / view.z, y: y + dy - ((y - view.y) * z) / view.z, z }
  schedule()
}
function reset() {
  images?.close()
  images = bounds = null
  graph?.destroy()
  graph = null
  world.replaceChildren()
  world.removeAttribute('style')
  pointers.clear()
  cancelAnimationFrame(frame)
  clearTimeout(timer)
  frame = timer = 0
}
async function render(keepView = false) {
  const current = ++version
  reset()
  const index = pages.selectedIndex
  $('#pages button').disabled = index === 0
  $('#pages button:last-child').disabled = index === pages.length - 1
  const model = await doc.page(index)
  if (current !== version) return
  const root = decode(model)
  if (!mxUtils.lightDarkColorSupported) mxUtils.preferDarkColor = reader.classList.contains('dark')
  graph = new Graph(world)
  graph.setEnabled(false)
  graph.setPanning(false)
  graph.setTooltips(false)
  graph.foldingEnabled = false
  graph.setConnectable(false)
  graph.model.setRoot(root)
  world.style.overflow = 'visible'
  bounds = graph.getGraphBounds()
  const color = model.getAttribute('background')
  stage.style.setProperty('--page-background', /^#[0-9a-f]{6}$/i.test(color) ? color : 'white')
  images = photos(world, doc)
  if (keepView) schedule()
  else fit()
}
export async function openReader(file, name, fail) {
  const current = ++version
  doc = documentReader()
  const [names] = await Promise.all([doc.load(file), loadEngine()])
  if (current !== version) return
  $('#name').textContent = name
  pages.replaceChildren(...names.map((name, i) => new Option(name.replaceAll('&amp;', '&'), i)))
  $('#pages').hidden = names.length < 2
  background.onclick = () => toggleBackground(fail)
  pages.onchange = () => render().catch(fail)
  reader.hidden = false
  $('#library').hidden = true
  await render()
}
export function closeReader() {
  version++
  reset()
  doc?.close()
  doc = null
  reader.hidden = true
  reader.classList.remove('focus')
  $('#library').hidden = false
}
$('#pages button').onclick = () => {
  pages.selectedIndex--
  pages.onchange()
}
$('#pages button:last-child').onclick = () => {
  pages.selectedIndex++
  pages.onchange()
}
$('#fit').onclick = fit
$('#plus').onclick = () => move(1.4)
$('#minus').onclick = () => move(1 / 1.4)
$('#zoom').onclick = () => move(1 / view.z)
$('#expand').onclick = $('#restore').onclick = () => reader.classList.toggle('focus')
window.addEventListener('resize', fit)
stage.onwheel = (e) => {
  e.preventDefault()
  move(Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY)
}
function gesture() {
  const [a, b = a] = pointers.values()
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
    d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
  }
}
let tap, lastTap
stage.onpointerdown = (e) => {
  stage.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, e)
  tap = pointers.size === 1 ? e : null
}
stage.onpointermove = (e) => {
  if (!pointers.has(e.pointerId)) return
  const a = gesture()
  pointers.set(e.pointerId, e)
  const b = gesture()
  if (tap && Math.hypot(tap.clientX - b.x, tap.clientY - b.y) > 6) tap = null
  move(a.d ? b.d / a.d : 1, a.x, a.y, b.x - a.x, b.y - a.y)
}
stage.onpointercancel = stage.onlostpointercapture = (e) => pointers.delete(e.pointerId)
stage.onpointerup = (e) => {
  pointers.delete(e.pointerId)
  if (tap && e.timeStamp - tap.timeStamp < 300) {
    if (
      lastTap &&
      e.timeStamp - lastTap.timeStamp < 320 &&
      Math.hypot(e.clientX - lastTap.clientX, e.clientY - lastTap.clientY) < 30
    ) {
      move(2, e.clientX, e.clientY)
      lastTap = null
    } else lastTap = e
  }
  tap = null
}
