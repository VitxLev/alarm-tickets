import { seatZones } from './ticket-options.js'

const hallRows = seatZones.flatMap(zone => zone.rows)
export const seatsPerRow = 8
const hallSeats = new Set(hallRows.flatMap(row =>
  Array.from({ length: seatsPerRow }, (_, index) => row + (index + 1))))

export function orderSeats(order) {
  return Array.isArray(order.seats) ? order.seats.filter(seat => hallSeats.has(seat)) : []
}

export function bookedSeats(event) {
  return new Set(event.demoOrders.flatMap(orderSeats))
}

export function seatLabel(seats) {
  return 'Места: ' + seats.join(', ')
}
