import { isTicketPrice } from './ticket-price.js'

export const seatsPerRow = 8
export const seatZones = [
  { id: 'vip', name: 'VIP', rows: ['А'], percent: 200 },
  { id: 'front', name: 'Ближе к сцене', rows: ['Б', 'В'], percent: 140 },
  { id: 'standard', name: 'Обычные места', rows: ['Г', 'Д', 'Е'], percent: 100 },
]

export const ticketCategories = [
  { id: 'floor', name: 'Танцпол', percent: 100 },
  ...seatZones,
  { id: 'meet', name: 'Митгрит', percent: 50 },
]

export function seatZoneId(seat) {
  return seatZones.find(zone => zone.rows.includes(seat[0]))?.id
}

function soldByCategory(orders) {
  const sold = Object.fromEntries(ticketCategories.map(category => [category.id, 0]))
  for (const order of orders) {
    if (Array.isArray(order.lines) && order.lines.length) {
      for (const line of order.lines) {
        const category = ticketCategories.find(item => item.id === line?.category || item.name === line?.name)
        if (category && Number.isSafeInteger(line.quantity) && line.quantity > 0) sold[category.id] += line.quantity
      }
    } else if (order.seats?.length && Array.isArray(order.seats)) {
      for (const seat of order.seats) {
        const zone = typeof seat === 'string' && seatZoneId(seat)
        if (zone) sold[zone] += 1
      }
    } else {
      sold.floor += order.quantity
    }
  }
  return sold
}

export function ticketOffers(event) {
  const sold = soldByCategory(event.demoOrders)
  return Object.fromEntries(ticketCategories.map(category => {
    const config = event.ticketCategories?.[category.id]
    const capacity = category.rows ? category.rows.length * seatsPerRow : Infinity
    const fallbackLimit = category.rows ? capacity : event.ticketLimit
    const configuredLimit = Number.isSafeInteger(config?.limit) && config.limit >= 0 ? config.limit : fallbackLimit
    const limit = Math.min(capacity, Math.max(sold[category.id], configuredLimit))
    const priceKopecks = isTicketPrice(config?.priceKopecks) ? config.priceKopecks
      : Math.min(9_999_999_999, Math.round(event.priceKopecks * category.percent / 100))
    return [category.id, { ...category, priceKopecks, capacity, limit, sold: sold[category.id],
      remaining: Math.max(0, limit - sold[category.id]) }]
  }))
}

export function availableAdmissionCount(event, offers = ticketOffers(event)) {
  const zoneRemaining = offers.floor.remaining + seatZones.reduce((sum, zone) => sum + offers[zone.id].remaining, 0)
  return Math.min(event.ticketLimit - event.ticketsSold, zoneRemaining)
}

export function admissionPrice(event) {
  const { meet, ...admission } = ticketOffers(event)
  const offers = Object.values(admission)
  const available = offers.filter(offer => offer.remaining > 0)
  return Math.min(...(available.length ? available : offers).map(offer => offer.priceKopecks))
}

export function orderOptions(offers, count, seats, meetCount) {
  const lines = []
  function add(id, quantity) {
    const { name, priceKopecks } = offers[id]
    if (quantity) lines.push({ category: id, name, quantity, unitPriceKopecks: priceKopecks })
  }

  if (seats.length) {
    for (const zone of seatZones) add(zone.id, seats.filter(seat => seatZoneId(seat) === zone.id).length)
  } else {
    add('floor', count)
  }
  add('meet', meetCount)
  return lines
}

export function orderTotal(order) {
  if (Array.isArray(order.lines) && order.lines.length && order.lines.every(line =>
    Number.isSafeInteger(line?.quantity) && line.quantity > 0 &&
    Number.isSafeInteger(line.unitPriceKopecks) && line.unitPriceKopecks >= 0)) {
    return order.lines.reduce((total, line) => total + line.quantity * line.unitPriceKopecks, 0)
  }
  return order.quantity * order.unitPriceKopecks
}
