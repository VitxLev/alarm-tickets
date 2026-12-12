import { formatTicketPrice } from './ticket-price.js'
import { orderSeats, seatLabel } from './hall-seats.js'
import { orderTotal } from './ticket-options.js'

const dialog = document.getElementById('event-orders')
const list = document.getElementById('order-history-list')
const template = document.getElementById('order-history-row')
const orderDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })

export function summarizeOrders(event) {
  const recorded = event.demoOrders.reduce((sum, order) => sum + order.quantity, 0)
  const unrecorded = Math.max(0, event.ticketsSold - recorded)
  const total = event.demoOrders.reduce((sum, order) => sum + orderTotal(order), 0)
  return { unrecorded, totalLabel: unrecorded && !recorded ? '—' : formatTicketPrice(total) }
}

function renderHistory(event) {
  const { unrecorded, totalLabel } = summarizeOrders(event)
  document.getElementById('order-history-event').textContent = event.name
  document.getElementById('order-history-sold').textContent = event.ticketsSold
  document.getElementById('order-history-total').textContent = totalLabel

  const legacy = document.getElementById('order-history-legacy')
  legacy.hidden = unrecorded === 0
  legacy.textContent = unrecorded
    ? 'Билетов оформлено до появления истории: ' + unrecorded + '. Суммы по ним не сохранены.'
    : ''

  document.getElementById('order-history-empty').hidden = event.demoOrders.length !== 0
  list.replaceChildren(...event.demoOrders.slice().reverse().map(order => {
    const row = template.content.firstElementChild.cloneNode(true)
    const date = row.querySelector('[data-order="date"]')
    date.dateTime = order.createdAt
    date.textContent = orderDate.format(new Date(order.createdAt))
    row.querySelector('[data-order="code"]').textContent = 'ALARM-DEMO:' + order.id
    const seats = orderSeats(order)
    const seatDetails = row.querySelector('[data-order="seats"]')
    seatDetails.hidden = !seats.length
    seatDetails.textContent = seats.length ? seatLabel(seats) : ''
    row.querySelector('[data-order="total"]').textContent = formatTicketPrice(orderTotal(order))
    row.querySelector('[data-order="quantity"]').textContent =
      Array.isArray(order.lines) && order.lines.length
        ? order.lines.map(line => line.name + ': ' + line.quantity + ' × ' + formatTicketPrice(line.unitPriceKopecks)).join('\n')
        : order.quantity + ' × ' + formatTicketPrice(order.unitPriceKopecks)
    return row
  }))
}

export function openOrderHistory(event) {
  dialog.dataset.eventId = event.id
  renderHistory(event)
  dialog.showModal()
}

export function refreshOrderHistory(events) {
  if (!dialog.open) return
  const event = events.find(item => item.id === dialog.dataset.eventId)
  if (event) renderHistory(event)
  else dialog.close()
}
