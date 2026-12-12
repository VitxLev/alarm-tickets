import { eventPath, eventPoster, readEvents, watchEvents } from './event-store.js'
import { formatTicketPrice } from './ticket-price.js'
import { admissionPrice } from './ticket-options.js'

const list = document.getElementById('schedule-events')
const empty = document.getElementById('schedule-empty')
const template = document.getElementById('schedule-card')

function renderSchedule() {
  const cards = readEvents().filter(event => event.published).map(event => {
    const card = template.content.firstElementChild.cloneNode(true)
    for (const field of ['date', 'age', 'name', 'kind', 'venue', 'address']) {
      const element = card.querySelector('[data-field="' + field + '"]')
      element.textContent = event[field] ?? ''
      element.hidden = !event[field]
    }
    card.querySelector('[data-field="price"]').textContent = 'от ' + formatTicketPrice(admissionPrice(event))

    const poster = eventPoster(event, list.dataset.root)
    if (poster) {
      const image = card.querySelector('[data-field="poster"]')
      image.src = poster.src
      image.width = poster.width
      image.height = poster.height
      image.hidden = false
    } else {
      const placeholder = card.querySelector('[data-field="placeholder"]')
      placeholder.textContent = event.name
      placeholder.hidden = false
    }

    const link = card.querySelector('[data-field="link"]')
    link.href = list.dataset.root + eventPath(event.id)
    link.setAttribute('aria-label', 'Подробнее о событии ' + event.name)
    return card
  })
  list.replaceChildren(...cards)
  empty.hidden = cards.length > 0
}

renderSchedule()
watchEvents(renderSchedule)
