import { eventPoster, readEvents, watchEvents } from './event-store.js'
import { admissionPrice, availableAdmissionCount } from './ticket-options.js'
import { formatTicketPrice } from './ticket-price.js'

const details = document.getElementById('event-details')
const unavailable = document.getElementById('event-unavailable')
const buyButton = document.getElementById('buy-ticket')
const dialog = document.getElementById('ticket-demo')
const eventId = details.dataset.id || new URLSearchParams(window.location.search).get('id')
let currentEvent = null

function setText(id, value) {
  document.getElementById(id).textContent = value ?? ''
}

function renderEvent() {
  const event = readEvents().find(item => item.id === eventId && item.published)
  const changed = event?.name !== currentEvent?.name || event?.date !== currentEvent?.date ||
    event?.venue !== currentEvent?.venue
  currentEvent = event
  if (changed && dialog.open) dialog.close()

  details.hidden = !event
  unavailable.hidden = Boolean(event)
  const remaining = event ? availableAdmissionCount(event) : 0
  buyButton.disabled = remaining === 0
  document.title = (event?.name ?? 'Событие недоступно') + ' — Alarm Tickets'
  if (!event) return

  for (const field of ['name', 'date', 'venue', 'kind', 'age', 'address']) {
    setText('event-' + field, event[field])
  }
  setText('event-price', formatTicketPrice(admissionPrice(event)))
  setText('event-remaining', remaining)
  setText('buy-ticket-label', remaining === 0 ? 'Билетов нет' : 'Купить билет')
  document.getElementById('event-category').hidden = !event.kind
  document.getElementById('event-address').hidden = !event.address

  const image = document.getElementById('event-poster')
  const placeholder = document.getElementById('event-poster-placeholder')
  const poster = eventPoster(event, details.dataset.root)
  image.hidden = !poster
  placeholder.hidden = Boolean(poster)
  if (poster) {
    image.src = poster.src
    image.width = poster.width
    image.height = poster.height
    image.alt = 'Постер мероприятия ' + event.name
  } else {
    placeholder.textContent = event.name
  }

  setText('ticket-event-description', [event.name, event.date, event.venue].join(' · '))
  setText('demo-pass-title', event.name)
  setText('ticket-event-date', event.date)
  setText('ticket-event-venue', event.venue)
}

export function getCurrentEvent() {
  return currentEvent
}

export function mountEventPage(onRefresh) {
  function refresh() {
    renderEvent()
    onRefresh()
  }
  refresh()
  watchEvents(refresh)
  return refresh
}
