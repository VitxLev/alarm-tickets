import { getCurrentEvent, mountEventPage } from './event-page.js'
import { changeEvents, EventChangeError, ticketsRemaining } from './event-store.js'
import { bookedSeats, seatLabel } from './hall-seats.js'
import { createSeatPicker } from './seat-picker.js'
import { availableAdmissionCount, orderOptions, orderTotal, seatZoneId, seatZones, ticketOffers } from './ticket-options.js'
import { formatTicketPrice } from './ticket-price.js'
import { drawTicketQr } from './ticket-qr.js'

const dialog = document.getElementById('ticket-demo')
const buyButton = document.getElementById('buy-ticket')
const title = document.getElementById('ticket-demo-title')
const form = document.getElementById('ticket-order')
const quantity = document.getElementById('ticket-quantity')
const meet = document.getElementById('ticket-meet')
const breakdown = document.getElementById('ticket-breakdown')
const total = document.getElementById('ticket-total')
const confirmation = document.getElementById('ticket-confirmation')
const qr = document.getElementById('ticket-qr')
const downloadLink = document.getElementById('download-ticket')
const error = document.getElementById('ticket-error')
const confirmButton = document.getElementById('confirm-ticket-order')
const mode = form.elements.namedItem('ticket-mode')
const selectedSeats = new Set()
const renderSeats = createSeatPicker(seat => {
  if (!selectedSeats.delete(seat)) selectedSeats.add(seat)
  showError('')
  updateAvailability()
})
let ticket = null
let pdfUrl = null
let confirming = false
let checkoutVersion = 0

function updateTotal() {
  const event = getCurrentEvent()
  if (!event) return
  const offers = ticketOffers(event)
  const seats = mode.value === 'seats' ? [...selectedSeats] : []
  const count = mode.value === 'seats' ? seats.length : Number(quantity.value)
  const maxMeet = Math.min(count, offers.meet.remaining)
  const meetCount = Math.min(maxMeet, Number(meet.value))
  for (const option of meet.options) {
    option.hidden = Number(option.value) > maxMeet
    option.disabled = option.hidden
  }
  meet.value = String(meetCount)
  meet.disabled = !maxMeet || confirming
  const lines = orderOptions(offers, count, seats, meetCount)
  total.value = formatTicketPrice(orderTotal({ lines, quantity: count, unitPriceKopecks: event.priceKopecks }))
  breakdown.replaceChildren(...lines.map(line => {
    const item = document.createElement('li')
    item.textContent = line.name + ': ' + line.quantity + ' × ' + formatTicketPrice(line.unitPriceKopecks)
    return item
  }))
}

function updateAvailability() {
  const event = getCurrentEvent()
  if (!event) return
  const offers = ticketOffers(event)
  const remaining = availableAdmissionCount(event, offers)
  const maxQuantity = Math.min(remaining, quantity.options.length)
  const maxFloor = Math.min(maxQuantity, offers.floor.remaining)
  const occupied = bookedSeats(event)
  const selectingSeats = mode.value === 'seats'
  const previousCount = selectedSeats.size
  const keptByZone = new Map()
  for (const seat of selectedSeats) {
    const zone = seatZoneId(seat)
    const kept = keptByZone.get(zone) ?? 0
    if (occupied.has(seat) || kept >= offers[zone].remaining) selectedSeats.delete(seat)
    else keptByZone.set(zone, kept + 1)
  }
  for (const seat of [...selectedSeats].slice(maxQuantity)) selectedSeats.delete(seat)
  if (dialog.open && !form.hidden && selectingSeats && selectedSeats.size < previousCount) {
    showError('Доступность мест изменилась. Проверьте выбор.')
  }

  const selected = Number(quantity.value) || 1
  for (const option of quantity.options) {
    option.hidden = Number(option.value) > maxFloor
    option.disabled = option.hidden
  }
  quantity.value = maxFloor ? String(Math.min(selected, maxFloor)) : ''
  document.getElementById('ticket-seat-panel').hidden = !selectingSeats
  document.getElementById('ticket-quantity-panel').hidden = selectingSeats
  renderSeats(occupied, selectedSeats, maxQuantity, confirming, offers)
  quantity.disabled = selectingSeats || maxFloor === 0 || confirming
  confirmButton.disabled = confirming || (selectingSeats ? selectedSeats.size === 0 : maxFloor === 0)
  document.getElementById('ticket-unit-price').textContent =
    formatTicketPrice(offers.floor.priceKopecks) + ' · осталось ' + Math.min(offers.floor.remaining, remaining)
  document.getElementById('ticket-meet-price').textContent =
    offers.meet.remaining ? '+ ' + formatTicketPrice(offers.meet.priceKopecks) + ' · осталось ' + offers.meet.remaining : 'Мест нет'
  document.getElementById('ticket-available').textContent =
    remaining ? 'Осталось билетов: ' + remaining : 'Билеты закончились.'
  updateTotal()
}

function showError(message) {
  error.textContent = message
  error.hidden = !message
}

quantity.addEventListener('change', updateTotal)
meet.addEventListener('change', updateTotal)
form.addEventListener('change', event => {
  if (event.target.name !== 'ticket-mode') return
  showError('')
  updateAvailability()
})

buyButton.addEventListener('click', () => {
  const event = getCurrentEvent()
  if (!event || availableAdmissionCount(event) === 0) return
  checkoutVersion += 1
  ticket = null
  form.reset()
  const offers = ticketOffers(event)
  if (seatZones.every(zone => offers[zone.id].remaining === 0)) mode.value = 'general'
  selectedSeats.clear()
  title.textContent = 'Демо покупки'
  confirmation.hidden = true
  form.hidden = false
  downloadLink.hidden = true
  showError('')
  updateAvailability()
  dialog.showModal()
})
const refreshEventPage = mountEventPage(updateAvailability)

document.getElementById('cancel-ticket-order').addEventListener('click', () => dialog.close())
dialog.addEventListener('close', () => {
  checkoutVersion += 1
  ticket = null
  if (pdfUrl) {
    URL.revokeObjectURL(pdfUrl)
    pdfUrl = null
  }
  downloadLink.removeAttribute('href')
})

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  const selectedEvent = getCurrentEvent()
  const seats = mode.value === 'seats' ? [...selectedSeats].sort() : []
  const count = mode.value === 'seats' ? seats.length : Number(quantity.value)
  const meetCount = Number(meet.value)
  if (confirming || !selectedEvent || !Number.isInteger(count) || count < 1 || count > quantity.options.length) return
  if (!Number.isInteger(meetCount) || meetCount < 0 || meetCount > count) return
  const lines = orderOptions(ticketOffers(selectedEvent), count, seats, meetCount)
  const version = checkoutVersion
  const { name: eventName, date: eventDate, venue: eventVenue } = selectedEvent
  confirming = true
  updateAvailability()
  showError('')

  const bytes = crypto.getRandomValues(new Uint8Array(6))
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase()
  const code = 'ALARM-DEMO:' + id
  const summary = 'Билетов: ' + count + ' · Итого: ' +
    formatTicketPrice(orderTotal({ lines, quantity: count, unitPriceKopecks: selectedEvent.priceKopecks }))

  try {
    try {
      drawTicketQr(qr, code)
    } catch {
      throw new EventChangeError('Не удалось создать QR-код. Попробуйте подтвердить заказ ещё раз.')
    }
    await changeEvents(events => {
      if (!dialog.open || version !== checkoutVersion) return events
      const latest = events.find(item => item.id === selectedEvent.id && item.published)
      if (!latest || latest.name !== eventName || latest.date !== eventDate || latest.venue !== eventVenue) {
        throw new EventChangeError('Данные события изменились. Откройте оформление заново.')
      }
      if (ticketsRemaining(latest) < count) {
        throw new EventChangeError('Билетов на это количество уже не хватает. Проверьте остаток.')
      }
      const offers = ticketOffers(latest)
      for (const line of lines) {
        const offer = offers[line.category]
        if (offer.priceKopecks !== line.unitPriceKopecks) {
          throw new EventChangeError('Цена изменилась. Проверьте новую сумму и подтвердите заказ ещё раз.')
        }
        if (line.quantity > offer.remaining) {
          throw new EventChangeError(offer.name + ': на это количество уже не хватает мест.')
        }
      }
      const occupied = bookedSeats(latest)
      if (seats.some(seat => occupied.has(seat))) {
        throw new EventChangeError('Одно или несколько выбранных мест уже заняты. Выберите другие.')
      }
      const order = { id, quantity: count, seats, lines, unitPriceKopecks: latest.priceKopecks, createdAt: new Date().toISOString() }
      return events.map(item => item.id === latest.id
        ? { ...item, ticketsSold: item.ticketsSold + count, demoOrders: [...item.demoOrders, order] }
        : item)
    })
    if (!dialog.open || version !== checkoutVersion) return
    const places = seats.length ? seatLabel(seats) : 'Зона: танцпол'
    const meetDetails = meetCount ? 'Митгрит: ' + meetCount : ''
    ticket = { eventName, eventDate, eventVenue, id, code, summary, places, meetDetails }
    title.textContent = 'Демозаказ подтверждён'
    document.getElementById('ticket-summary').textContent = summary
    const receiptSeats = document.getElementById('ticket-receipt-seats')
    receiptSeats.textContent = places
    receiptSeats.hidden = false
    const receiptMeet = document.getElementById('ticket-receipt-meet')
    receiptMeet.textContent = meetDetails
    receiptMeet.hidden = !meetDetails
    document.getElementById('ticket-code').textContent = code
    form.hidden = true
    confirmation.hidden = false
    document.getElementById('close-ticket-confirmation').focus()
  } catch (failure) {
    showError(failure instanceof EventChangeError ? failure.message : 'Не удалось сохранить демозаказ в этом браузере.')
  } finally {
    confirming = false
    refreshEventPage()
  }

  const currentTicket = ticket
  if (!currentTicket) return
  try {
    const { createTicketPdf } = await import('./ticket-pdf.js')
    if (ticket !== currentTicket) return
    pdfUrl = URL.createObjectURL(createTicketPdf(currentTicket, qr))
    downloadLink.href = pdfUrl
    downloadLink.download = 'alarm-demo-' + id.toLowerCase() + '.pdf'
    downloadLink.hidden = false
  } catch {
    if (ticket === currentTicket) showError('Демозаказ подтверждён, но PDF подготовить не удалось.')
  }
})
