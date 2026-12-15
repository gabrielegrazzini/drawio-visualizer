import { documentReader, thumbnail } from './document.js'
import { openReader, closeReader } from './reader.js'

const $ = (s) => document.querySelector(s)
const paths = {
  moon: 'M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.2Q12 12 12 14M12 17h.01',
  upload: 'M4 15v4q0 2 2 2h12q2 0 2-2v-4M12 15V3m-5 5 5-5 5 5',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  sort: 'M8 5h13M8 10h10M8 15h7M4 4v16m-3-3 3 3 3-3',
  down: 'M6 9l6 6 6-6',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list: 'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M6 18 18 6',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  restore: 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
  fit: 'M7 3H3v4m14-4h4v4M3 17v4h4m10 0h4v-4M7 8h10v8H7z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
}
const icon = (name) =>
  `<svg aria-hidden="true" class="ui" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'more' ? 3.5 : 2}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)))
const samples = [
  ['flow', 'Flusso di accesso'],
  ['cloud', 'Architettura cloud'],
  ['map', 'Mappa del progetto'],
].map(([id, name]) => ({
  id,
  name,
  preview: id + '.webp',
  sample: true,
  pages: 1,
  size: 0,
  date: 0,
}))
const dialog = $('dialog')
dialog.querySelector('button').onclick = () => dialog.close()
function message(title, lines, actions = []) {
  $('h2').textContent = title
  const content = $('#content')
  content.replaceChildren()
  for (const line of lines) {
    const p = document.createElement('p')
    p.textContent = line
    content.append(p)
  }
  for (const [text, fn, danger] of actions) {
    const button = document.createElement('button')
    button.textContent = text
    if (danger) button.className = 'danger'
    button.onclick = () => {
      dialog.close()
      fn()
    }
    content.append(button)
  }
  dialog.showModal()
}
let timeout
function toast(text, ms = 3500) {
  clearTimeout(timeout)
  $('#toast').textContent = text
  $('#toast').hidden = !text
  if (ms) timeout = setTimeout(() => toast('', 0), ms)
}
$('#help').onclick = $('#status').onclick = () =>
  message('Usare Folio', [
    'In Safari, tocca Condividi e poi Aggiungi alla schermata Home. Apri Folio dalla Home con la rete attiva e attendi “Pronto offline” prima di importare.',
    'Importa file .drawio o .xml. I file restano sul dispositivo, nella memoria di questa app. Conserva gli originali perché iOS può eliminare i dati locali.',
    'Tocca la luna nel lettore per usare lo sfondo nero o il sole per ripristinare lo sfondo dello schema.',
    'Trascina per spostarti, pizzica per lo zoom o tocca due volte per ingrandire. Gli schemi sono in sola lettura. Usa immagini incorporate perché quelle esterne non vengono scaricate.',
  ])
async function offline() {
  let status = 'Offline non disponibile'
  try {
    const registration = await navigator.serviceWorker.register('./sw.js')
    const worker = registration.installing
    if (worker)
      await new Promise((resolve, reject) => {
        function check() {
          if (worker.state === 'activated') resolve()
          if (worker.state === 'redundant') reject()
        }
        worker.addEventListener('statechange', check)
        check()
      })
    await navigator.serviceWorker.ready
    status = 'Pronto offline'
    $('#status').classList.add('ready')
  } catch {}
  $('#status b').textContent = status
}
offline()

// The index stays small even when each original is hundreds of megabytes.
const db = new Promise((resolve, reject) => {
  const req = indexedDB.open('folio', 1)
  req.onupgradeneeded = () => {
    req.result.createObjectStore('meta', { keyPath: 'id' })
    req.result.createObjectStore('files')
  }
  req.onsuccess = () => resolve(req.result)
  req.onerror = reject
})
async function transaction(stores, mode, operation) {
  const connection = await db
  return new Promise((resolve, reject) => {
    const tx = connection.transaction(stores, mode)
    const result = operation(...stores.map((s) => tx.objectStore(s)))
    tx.oncomplete = () => resolve(result?.result)
    tx.onabort = () => reject(tx.error)
  })
}
let items = [],
  layout = 'grid',
  opening = false,
  scroll = 0
const fileOf = (item) =>
  item.sample
    ? fetch(item.id + '.drawio').then((r) => r.blob())
    : transaction(['files'], 'readonly', (s) => s.get(item.id))
function size(bytes) {
  return bytes < 1048576
    ? Math.ceil(bytes / 1024) + ' KB'
    : (bytes / 1048576).toLocaleString('it', { maximumFractionDigits: 1 }) + ' MB'
}
function render() {
  const query = $('#search').value.toLowerCase().trim()
  const cards = $('#cards')
  cards.replaceChildren()
  cards.classList.toggle('lines', layout === 'list')
  for (const mode of ['grid', 'list']) $('#' + mode).setAttribute('aria-pressed', mode === layout)
  $('.sort span').textContent = $('#order').selectedOptions[0].text
  const compare = {
    name: (a, b) => a.name.localeCompare(b.name, 'it'),
    size: (a, b) => b.size - a.size,
    recent: (a, b) => b.date - a.date,
  }
  for (const item of items
    .filter((i) => i.name.toLowerCase().includes(query))
    .sort(compare[$('#order').value])) {
    const card = document.createElement('article')
    card.className = 'card'
    card.innerHTML = `<button class="open"><span class="thumb"><img loading="lazy" alt=""></span><span class="info"><b></b><span></span></span></button><button class="square more">${icon('more')}</button>`
    card.querySelector('img').src = item.preview
    card.querySelector('b').textContent = item.name
    card.querySelector('.info span').textContent =
      (item.sample ? 'Esempio' : size(item.size)) +
      '  ·  ' +
      item.pages +
      (item.pages === 1 ? ' pagina' : ' pagine')
    card.querySelector('.open').onclick = () => open(item)
    const more = card.querySelector('.more')
    more.setAttribute('aria-label', 'Opzioni per ' + item.name)
    more.onclick = () =>
      message(
        item.name,
        [card.querySelector('.info span').textContent],
        [
          ['Apri schema', () => open(item)],
          [
            'Rimuovi dalla libreria',
            () =>
              message(
                'Rimuovere lo schema?',
                ['Verrà rimossa solo la copia locale di “' + item.name + '”.'],
                [
                  ['Annulla', () => {}],
                  [
                    'Rimuovi',
                    async () => {
                      try {
                        await transaction(['meta', 'files'], 'readwrite', (m, f) => {
                          if (item.sample) m.put({ id: item.id, removed: true })
                          else m.delete(item.id)
                          f.delete(item.id)
                        })
                        items = items.filter((i) => i !== item)
                        render()
                      } catch {
                        toast('Rimozione non riuscita')
                      }
                    },
                    true,
                  ],
                ],
              ),
            true,
          ],
        ],
      )
    cards.append(card)
  }
  $('#empty').hidden = !!cards.children.length
  $('#empty').textContent = query
    ? 'Nessuno schema trovato'
    : 'Importa il tuo primo schema per iniziare.'
}
$('#search').oninput = $('#order').onchange = render
for (const mode of ['grid', 'list'])
  $('#' + mode).onclick = () => {
    layout = mode
    render()
  }
async function open(item) {
  if (opening) return
  opening = true
  scroll = window.scrollY
  toast('Apertura dello schema…', 0)
  try {
    await openReader(await fileOf(item), item.name, () =>
      toast('Impossibile leggere questa pagina'),
    )
    document.title = item.name + ' · Folio'
    toast('', 0)
  } catch (error) {
    console.error(error)
    closeReader()
    toast('Impossibile aprire lo schema. Controlla il formato del file.')
  } finally {
    opening = false
  }
}
$('#back').onclick = () => {
  closeReader()
  document.title = 'Folio · Libreria'
  window.scrollTo(0, scroll)
}
document.onkeydown = (e) => {
  if (e.key === 'Escape' && !$('#reader').hidden) $('#back').click()
}
async function importFiles(files) {
  const failures = []
  for (const file of files) {
    toast('Importazione di ' + file.name + '…', 0)
    const doc = documentReader()
    try {
      const names = await doc.load(file)
      const model = await doc.page(0)
      const item = {
        id: crypto.randomUUID(),
        date: Date.now(),
        size: file.size,
        pages: names.length,
        name: file.name.replace(/\.(drawio|xml)$/i, ''),
        preview: thumbnail(model),
      }
      doc.close()
      // WebKit can stall when storing a Blob in an IndexedDB transaction.
      const bytes = await file.arrayBuffer()
      await transaction(['meta', 'files'], 'readwrite', (m, f) => {
        m.add(item)
        f.add(bytes, item.id)
      })
      items.unshift(item)
      $('#search').value = ''
      render()
    } catch (error) {
      console.error(error.name, error.message)
      failures.push(
        file.name +
          (error.name === 'QuotaExceededError'
            ? ' — spazio insufficiente'
            : ' — formato non valido o memoria locale non disponibile'),
      )
    } finally {
      doc.close()
    }
  }
  toast('', 0)
  if (failures.length) message('Importazione non riuscita', failures)
  else navigator.storage?.persist?.().catch(() => {})
}
document.querySelectorAll('[data-import]').forEach((b) => (b.onclick = () => $('#files').click()))
$('#files').onchange = (e) => {
  importFiles([...e.target.files])
  e.target.value = ''
}
window.ondragover = (e) => {
  e.preventDefault()
  $('.drop').classList.add('over')
}
window.ondragleave = () => $('.drop').classList.remove('over')
window.ondrop = (e) => {
  e.preventDefault()
  $('.drop').classList.remove('over')
  if ($('#reader').hidden && e.dataTransfer.files.length) importFiles([...e.dataTransfer.files])
}
transaction(['meta'], 'readonly', (m) => m.getAll())
  .then((saved) => {
    items = [
      ...saved.filter((i) => !i.removed),
      ...samples.filter((i) => !saved.some((s) => s.id === i.id)),
    ]
    render()
  })
  .catch(() => {
    items = samples
    render()
    toast('Memoria locale non disponibile')
  })
