import { getCurrentEvent, mountEventPage } from './event-page.js'
import { changeEvents, EventChangeError, ticketsRemaining } from './event-store.js'
import { bookedSeats, seatLabel } from './hall-seats.js'
import { createSeatPicker } from './seat-picker.js'
import { meetPrice, orderOptions, orderTotal } from './ticket-options.js'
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
  const seats = mode.value === 'seats' ? [...selectedSeats] : []
  const count = mode.value === 'seats' ? seats.length : Number(quantity.value)
  const meetCount = Math.min(count, Number(meet.value))
  for (const option of meet.options) {
    option.hidden = Number(option.value) > count
    option.disabled = option.hidden
  }
  meet.value = String(meetCount)
  meet.disabled = !count || confirming
  const lines = orderOptions(event.priceKopecks, count, seats, meetCount)
  total.value = formatTicketPrice(orderTotal({ lines, quantity: count, unitPriceKopecks: event.priceKopecks }))
  breakdown.replaceChildren(...lines.map(line => {
    const item = document.createElement('li')
    item.textContent = line.name + ': ' + line.quantity + ' × ' + formatTicketPrice(line.unitPriceKopecks)
    return item
  }))
}

function updateAvailability() {
  const event = getCurrentEvent()
  const remaining = event ? ticketsRemaining(event) : 0
  const maxQuantity = Math.min(remaining, quantity.options.length)
  const occupied = event ? bookedSeats(event) : new Set()
  const selectingSeats = mode.value === 'seats'
  const previousCount = selectedSeats.size
  for (const seat of selectedSeats) {
    if (occupied.has(seat)) selectedSeats.delete(seat)
  }
  for (const seat of [...selectedSeats].slice(maxQuantity)) selectedSeats.delete(seat)
  if (dialog.open && !form.hidden && selectingSeats && selectedSeats.size < previousCount) {
    showError('Доступность мест изменилась. Проверьте выбор.')
  }

  const selected = Number(quantity.value) || 1
  for (const option of quantity.options) {
    option.hidden = Number(option.value) > maxQuantity
    option.disabled = option.hidden
  }
  quantity.value = maxQuantity ? String(Math.min(selected, maxQuantity)) : ''
  document.getElementById('ticket-seat-panel').hidden = !selectingSeats
  document.getElementById('ticket-quantity-panel').hidden = selectingSeats
  renderSeats(occupied, selectedSeats, maxQuantity, confirming, event?.priceKopecks ?? 0)
  quantity.disabled = selectingSeats || maxQuantity === 0 || confirming
  confirmButton.disabled = confirming || maxQuantity === 0 || (selectingSeats && selectedSeats.size === 0)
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
  if (!event || ticketsRemaining(event) === 0) return
  checkoutVersion += 1
  ticket = null
  form.reset()
  selectedSeats.clear()
  title.textContent = 'Демо покупки'
  confirmation.hidden = true
  form.hidden = false
  downloadLink.hidden = true
  showError('')
  document.getElementById('ticket-unit-price').textContent = formatTicketPrice(event.priceKopecks)
  document.getElementById('ticket-meet-price').textContent = '+ ' + formatTicketPrice(meetPrice(event.priceKopecks))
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
  const lines = orderOptions(selectedEvent.priceKopecks, count, seats, meetCount)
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
      if (!latest || latest.priceKopecks !== selectedEvent.priceKopecks ||
          latest.name !== eventName || latest.date !== eventDate || latest.venue !== eventVenue) {
        throw new EventChangeError('Данные события изменились. Откройте оформление заново.')
      }
      if (ticketsRemaining(latest) < count) {
        throw new EventChangeError('Билетов на это количество уже не хватает. Проверьте остаток.')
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
