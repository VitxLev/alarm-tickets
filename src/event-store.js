import { defaultPriceKopecks, isTicketPrice } from './ticket-price.js'

const storageKey = 'alarm-organizer-events-v1'
export const defaultTicketLimit = 100

export class EventChangeError extends Error {}

export function ticketsRemaining(event) {
  return event.ticketLimit - event.ticketsSold
}

function isTicketCount(count) {
  return Number.isSafeInteger(count) && count >= 0
}

function isDemoOrder(order) {
  return typeof order?.id === 'string' && isTicketCount(order.quantity) && order.quantity > 0 &&
    isTicketPrice(order.unitPriceKopecks) && typeof order.createdAt === 'string' &&
    Number.isFinite(new Date(order.createdAt).getTime())
}

const initialEvents = [
  {
    id: 'tuborosho',
    name: 'TUBOROSHO',
    date: '27 сентября · 18:00–22:00',
    venue: 'Aurora',
    published: true,
    kind: 'Сольный концерт',
    age: '14+',
    address: 'Пироговская набережная, 5/2',
    poster: 'tuborosho.jpg',
    width: 1088,
    height: 1280,
  },
  {
    id: 'yg-imma',
    name: 'YG IMMA',
    date: '20 сентября',
    venue: 'Factory 3',
    published: true,
    kind: 'Концерт',
    age: '14+',
    poster: 'yg-imma.jpg',
    width: 1254,
    height: 1254,
  },
  {
    id: 'summer-project-x',
    name: 'SUMMER PROJECT X',
    date: '6 июля · 17:30–22:00',
    venue: 'Cult',
    published: true,
    kind: 'Вечеринка',
    age: '14+',
    poster: 'summer-project-x.jpg',
    width: 1024,
    height: 1280,
  },
].map(event => ({ ...event, priceKopecks: defaultPriceKopecks, ticketLimit: defaultTicketLimit, ticketsSold: 0, demoOrders: [] }))

const initialById = new Map(initialEvents.map(event => [event.id, event]))

function isUploadedPoster(poster) {
  return typeof poster?.src === 'string' &&
    /^data:image\/(?:webp|jpeg);base64,/.test(poster.src) &&
    Number.isInteger(poster.width) && poster.width > 0 &&
    Number.isInteger(poster.height) && poster.height > 0
}

export function eventPoster(event, root) {
  if (isUploadedPoster(event?.uploadedPoster)) return event.uploadedPoster
  if (!event?.poster) return null
  return { src: root + 'posters/' + event.poster, width: event.width, height: event.height }
}

export function readEvents() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (Array.isArray(saved)) {
      return saved
        .filter(event => typeof event?.id === 'string' && typeof event.name === 'string' &&
          typeof event.date === 'string' && typeof event.venue === 'string' &&
          typeof event.published === 'boolean')
        .map(event => ({
          ...initialById.get(event.id),
          id: event.id,
          name: event.name,
          date: event.date,
          venue: event.venue,
          published: event.published,
          priceKopecks: isTicketPrice(event.priceKopecks) ? event.priceKopecks : defaultPriceKopecks,
          ticketCategories: event.ticketCategories,
          ticketLimit: Math.max(isTicketCount(event.ticketLimit) ? event.ticketLimit : defaultTicketLimit,
            isTicketCount(event.ticketsSold) ? event.ticketsSold : 0),
          ticketsSold: isTicketCount(event.ticketsSold) ? event.ticketsSold : 0,
          demoOrders: Array.isArray(event.demoOrders) ? event.demoOrders.filter(isDemoOrder) : [],
          uploadedPoster: isUploadedPoster(event.uploadedPoster) ? event.uploadedPoster : null,
        }))
    }
  } catch {
    // The static catalog remains usable if browser storage is unavailable.
  }
  return initialEvents
}

export async function changeEvents(change) {
  function apply() {
    const current = readEvents()
    const next = change(current)
    if (next !== current) {
      localStorage.setItem(storageKey, JSON.stringify(next.map(event => ({
        id: event.id,
        name: event.name,
        date: event.date,
        venue: event.venue,
        published: event.published,
        uploadedPoster: event.uploadedPoster,
        priceKopecks: event.priceKopecks,
        ticketCategories: event.ticketCategories,
        ticketLimit: event.ticketLimit,
        ticketsSold: event.ticketsSold,
        demoOrders: event.demoOrders,
      }))))
    }
    return next
  }

  // Read and write under the same lock so tabs cannot overwrite each other's purchases.
  return navigator.locks ? navigator.locks.request(storageKey, apply) : apply()
}

export function eventPath(id) {
  if (initialById.has(id)) return 'events/' + id + '/'
  return 'events/?' + new URLSearchParams({ id })
}

export function watchEvents(refresh) {
  window.addEventListener('storage', event => {
    if (event.storageArea === localStorage && (event.key === storageKey || event.key === null)) refresh()
  })
  window.addEventListener('pageshow', event => {
    if (event.persisted) refresh()
  })
}
