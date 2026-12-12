import { changeEvents, defaultTicketLimit, EventChangeError, eventPoster, readEvents, watchEvents } from './event-store.js'
import { openOrderHistory, refreshOrderHistory, summarizeOrders } from './organizer-orders.js'
import { preparePoster } from './poster-upload.js'
import { admissionPrice, availableAdmissionCount, ticketCategories, ticketOffers } from './ticket-options.js'
import { defaultPriceKopecks, formatTicketPrice, isTicketPrice } from './ticket-price.js'

const list = document.getElementById('organizer-events')
const rowTemplate = document.getElementById('organizer-row')
const status = document.getElementById('organizer-status')
const newEventButton = document.getElementById('new-event')
const dialog = document.getElementById('event-editor')
const form = document.getElementById('event-form')
const error = document.getElementById('editor-error')
const posterInput = document.getElementById('event-poster-upload')
const posterStatus = document.getElementById('poster-status')
const posterPreview = document.getElementById('poster-preview')
const posterImage = document.getElementById('poster-preview-image')
const removePosterButton = document.getElementById('remove-poster')
const saveButton = document.getElementById('save-event')
let editingId = null
let events = readEvents()
let pendingPoster
let selectionVersion = 0

function renderEvents() {
  const publishedCount = events.filter(event => event.published).length
  document.getElementById('event-count').textContent = events.length
  document.getElementById('published-count').textContent = publishedCount
  document.getElementById('draft-count').textContent = events.length - publishedCount

  list.replaceChildren(...events.map(event => {
    const row = rowTemplate.content.firstElementChild.cloneNode(true)
    row.dataset.id = event.id
    row.querySelector('[data-field="status"]').textContent = event.published ? 'Опубликовано' : 'Черновик'
    row.querySelector('[data-field="name"]').textContent = event.name
    row.querySelector('[data-field="details"]').textContent =
      [event.date, event.venue, 'от ' + formatTicketPrice(admissionPrice(event))].join(' · ')
    row.querySelector('[data-field="availability"]').textContent =
      'Доступно входных билетов: ' + availableAdmissionCount(event) + ' · общий лимит: ' + event.ticketLimit
    row.querySelector('[data-field="sales"]').textContent =
      'Продано: ' + event.ticketsSold + ' · Сумма по заказам: ' + summarizeOrders(event).totalLabel

    row.querySelector('[data-action="orders"]').setAttribute('aria-label', 'Демозаказы: ' + event.name)
    const edit = row.querySelector('[data-action="edit"]')
    edit.setAttribute('aria-label', 'Изменить: ' + event.name)
    const toggle = row.querySelector('[data-action="toggle"]')
    toggle.textContent = event.published ? 'В черновики' : 'Опубликовать'
    toggle.setAttribute('aria-label', toggle.textContent + ': ' + event.name)
    return row
  }))
  refreshOrderHistory(events)
}

async function saveEvents(change, message, feedback) {
  try {
    events = await changeEvents(change)
  } catch (error) {
    if (error instanceof EventChangeError) feedback.textContent = error.message
    else if (error.name === 'QuotaExceededError') {
      feedback.textContent = 'Хранилище браузера заполнено. Уберите загруженный постер или выберите изображение меньшего размера.'
    } else feedback.textContent = 'Не удалось сохранить изменения в этом браузере.'
    feedback.hidden = false
    return false
  }

  renderEvents()
  status.textContent = message
  return true
}

function focusAction(id, action) {
  const row = Array.from(list.children).find(item => item.dataset.id === id)
  row?.querySelector('[data-action="' + action + '"]').focus()
}

function openEditor(event) {
  form.reset()
  error.hidden = true
  selectionVersion += 1
  pendingPoster = undefined
  posterStatus.textContent = ''
  saveButton.disabled = false
  editingId = event?.id ?? null
  document.getElementById('editor-title').textContent = event ? 'Изменить событие' : 'Новое событие'
  if (event) {
    for (const field of ['name', 'date', 'venue']) form.elements.namedItem(field).value = event[field]
  }
  form.elements.namedItem('ticketLimit').value = event?.ticketLimit ?? defaultTicketLimit
  renderTicketCategories(event ?? { priceKopecks: defaultPriceKopecks, ticketLimit: defaultTicketLimit, demoOrders: [] })
  updatePosterPreview()
  dialog.showModal()
}

function renderTicketCategories(event) {
  const offers = ticketOffers(event)
  const template = document.getElementById('event-ticket-category')
  document.getElementById('event-ticket-categories').replaceChildren(...ticketCategories.map(category => {
    const offer = offers[category.id]
    const row = template.content.firstElementChild.cloneNode(true)
    row.querySelector('[data-category-name]').textContent = category.name
    row.querySelector('[data-category-sold]').textContent =
      'Продано: ' + offer.sold + (category.rows ? ' · мест на схеме: ' + offer.capacity : '')
    const price = row.querySelector('[data-category-price]')
    price.name = category.id + '-price'
    price.setAttribute('aria-label', category.name + ': цена, ₽')
    price.value = offer.priceKopecks / 100
    const limit = row.querySelector('[data-category-limit]')
    limit.name = category.id + '-limit'
    limit.setAttribute('aria-label', category.name + ': лимит')
    if (category.rows) limit.max = offer.capacity
    limit.value = offer.limit
    return row
  }))
}

function updatePosterPreview() {
  const existing = events.find(event => event.id === editingId)
  const uploadedPoster = pendingPoster === undefined ? existing?.uploadedPoster : pendingPoster
  const poster = eventPoster({ ...existing, uploadedPoster }, dialog.dataset.root)
  posterPreview.hidden = !poster
  removePosterButton.hidden = !uploadedPoster
  if (poster) posterImage.src = poster.src
  else posterImage.removeAttribute('src')
}

posterInput.addEventListener('change', async () => {
  const file = posterInput.files[0]
  if (!file) return
  const version = ++selectionVersion
  saveButton.disabled = true
  error.hidden = true
  posterStatus.textContent = 'Подготавливаем изображение…'

  try {
    const poster = await preparePoster(file)
    if (version !== selectionVersion || !dialog.open) return
    pendingPoster = poster
    updatePosterPreview()
    posterStatus.textContent = 'Постер готов. Сохраните событие, чтобы применить его.'
  } catch (failure) {
    if (version !== selectionVersion || !dialog.open) return
    posterInput.value = ''
    posterStatus.textContent = ''
    error.textContent = failure.message
    error.hidden = false
  } finally {
    if (version === selectionVersion) saveButton.disabled = false
  }
})

removePosterButton.addEventListener('click', () => {
  selectionVersion += 1
  pendingPoster = null
  posterInput.value = ''
  saveButton.disabled = false
  error.hidden = true
  posterStatus.textContent = 'Загруженный постер будет убран после сохранения.'
  updatePosterPreview()
  posterInput.focus()
})

newEventButton.addEventListener('click', () => openEditor())
document.getElementById('cancel-event-edit').addEventListener('click', () => dialog.close())
document.getElementById('event-orders').addEventListener('close', event => {
  focusAction(event.currentTarget.dataset.eventId, 'orders')
})

watchEvents(() => {
  events = readEvents()
  renderEvents()
})

list.addEventListener('click', async click => {
  const button = click.target.closest('button[data-action]')
  if (!button) return
  const event = events.find(item => item.id === button.closest('li').dataset.id)
  if (!event) return
  if (button.dataset.action === 'orders') {
    openOrderHistory(event)
    return
  }
  if (button.dataset.action === 'edit') {
    openEditor(event)
    return
  }

  const published = !event.published
  const message = published ? 'Событие опубликовано в афише этого браузера.' : 'Событие переведено в черновики.'
  button.disabled = true
  const saved = await saveEvents(current => current.map(item => item.id === event.id ? { ...item, published } : item), message, status)
  button.disabled = false
  if (saved) {
    focusAction(event.id, 'toggle')
  }
})

form.addEventListener('submit', async submit => {
  submit.preventDefault()
  if (saveButton.disabled) return
  const fields = new FormData(form)
  const name = fields.get('name').trim()
  const date = fields.get('date').trim()
  const venue = fields.get('venue').trim()

  if (!name || !date || !venue) {
    error.textContent = 'Заполните название, дату и площадку.'
    error.hidden = false
    return
  }

  const limit = fields.get('ticketLimit')
  const ticketLimit = Number(limit)
  if (limit === '' || !Number.isSafeInteger(ticketLimit) || ticketLimit < 0) {
    error.textContent = 'Укажите целое количество билетов, не меньше нуля.'
    error.hidden = false
    return
  }
  const categories = {}
  for (const category of ticketCategories) {
    const price = fields.get(category.id + '-price')
    const limit = fields.get(category.id + '-limit')
    const priceKopecks = Math.round(Number(price) * 100)
    const count = Number(limit)
    if (price === '' || !isTicketPrice(priceKopecks) || limit === '' || !Number.isSafeInteger(count) ||
        !form.elements.namedItem(category.id + '-limit').validity.valid) {
      error.textContent = 'Проверьте цену и лимит категории «' + category.name + '».'
      error.hidden = false
      return
    }
    categories[category.id] = { priceKopecks, limit: count }
  }

  const isEdit = editingId !== null
  const id = editingId ?? Array.from(crypto.getRandomValues(new Uint32Array(2)), part => part.toString(16).padStart(8, '0')).join('')
  const poster = pendingPoster
  saveButton.disabled = true
  const saved = await saveEvents(current => {
    const existing = current.find(event => event.id === id)
    const ticketsSold = existing?.ticketsSold ?? 0
    if (ticketLimit < ticketsSold) {
      throw new EventChangeError('Лимит не может быть меньше числа уже оформленных билетов: ' + ticketsSold + '.')
    }
    if (existing) {
      for (const offer of Object.values(ticketOffers(existing))) {
        if (categories[offer.id].limit < offer.sold) {
          throw new EventChangeError(offer.name + ': лимит не может быть меньше уже оформленного количества (' + offer.sold + ').')
        }
      }
    }
    const uploadedPoster = poster === undefined ? existing?.uploadedPoster : poster
    const event = { ...existing, id, name, date, venue, published: existing?.published ?? false,
      uploadedPoster, priceKopecks: categories.floor.priceKopecks, ticketCategories: categories,
      ticketLimit, ticketsSold, demoOrders: existing?.demoOrders ?? [] }
    return existing ? current.map(item => item.id === id ? event : item) : [event, ...current]
  }, isEdit ? 'Изменения сохранены.' : 'Черновик создан.', error)
  saveButton.disabled = false
  if (saved) {
    dialog.close()
    focusAction(id, 'edit')
  }
})

renderEvents()
newEventButton.disabled = false
