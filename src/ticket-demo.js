import QRCode from 'qrcode'
import { getCurrentEvent, mountEventPage } from './event-page.js'
import { changeEvents, EventChangeError, ticketsRemaining } from './event-store.js'
import { formatTicketPrice } from './ticket-price.js'

const dialog = document.getElementById('ticket-demo')
const buyButton = document.getElementById('buy-ticket')
const title = document.getElementById('ticket-demo-title')
const form = document.getElementById('ticket-order')
const quantity = document.getElementById('ticket-quantity')
const total = document.getElementById('ticket-total')
const confirmation = document.getElementById('ticket-confirmation')
const qr = document.getElementById('ticket-qr')
const downloadLink = document.getElementById('download-ticket')
const error = document.getElementById('ticket-error')
const confirmButton = document.getElementById('confirm-ticket-order')
let ticket = null
let pdfUrl = null
let confirming = false
let checkoutVersion = 0

function updateTotal() {
  const event = getCurrentEvent()
  if (!event) return
  total.value = formatTicketPrice(event.priceKopecks * Number(quantity.value))
}

function updateAvailability() {
  const event = getCurrentEvent()
  const remaining = event ? ticketsRemaining(event) : 0
  const maxQuantity = Math.min(remaining, quantity.options.length)
  const selected = Number(quantity.value) || 1
  for (const option of quantity.options) {
    option.hidden = Number(option.value) > maxQuantity
    option.disabled = option.hidden
  }
  quantity.value = maxQuantity ? String(Math.min(selected, maxQuantity)) : ''
  quantity.disabled = maxQuantity === 0 || confirming
  confirmButton.disabled = quantity.disabled
  document.getElementById('ticket-available').textContent =
    remaining ? 'Осталось билетов: ' + remaining : 'Билеты закончились.'
  updateTotal()
}

function showError(message) {
  error.textContent = message
  error.hidden = !message
}

quantity.addEventListener('change', updateTotal)

buyButton.addEventListener('click', () => {
  const event = getCurrentEvent()
  if (!event || ticketsRemaining(event) === 0) return
  checkoutVersion += 1
  ticket = null
  form.reset()
  title.textContent = 'Демо покупки'
  confirmation.hidden = true
  form.hidden = false
  downloadLink.hidden = true
  showError('')
  document.getElementById('ticket-unit-price').textContent = formatTicketPrice(event.priceKopecks)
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
  const count = Number(quantity.value)
  if (confirming || !selectedEvent || !Number.isInteger(count) || count < 1 || count > quantity.options.length) return
  const version = checkoutVersion
  const { name: eventName, date: eventDate, venue: eventVenue } = selectedEvent
  confirming = true
  updateAvailability()
  showError('')

  const bytes = crypto.getRandomValues(new Uint8Array(6))
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase()
  const code = 'ALARM-DEMO:' + id
  const summary = 'Билетов: ' + count + ' · Итого: ' + formatTicketPrice(selectedEvent.priceKopecks * count)

  try {
    try {
      await QRCode.toCanvas(qr, code, { scale: 10, margin: 4 })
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
      const order = { id, quantity: count, unitPriceKopecks: latest.priceKopecks, createdAt: new Date().toISOString() }
      return events.map(item => item.id === latest.id
        ? { ...item, ticketsSold: item.ticketsSold + count, demoOrders: [...item.demoOrders, order] }
        : item)
    })
    if (!dialog.open || version !== checkoutVersion) return
    ticket = { eventName, eventDate, eventVenue, id, code, summary }
    title.textContent = 'Демозаказ подтверждён'
    document.getElementById('ticket-summary').textContent = summary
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
