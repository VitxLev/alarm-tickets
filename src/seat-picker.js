import { seatsPerRow, seatZoneId, seatZones } from './ticket-options.js'
import { formatTicketPrice } from './ticket-price.js'

export function createSeatPicker(onSelect) {
  const container = document.getElementById('ticket-seat-rows')
  const rowTemplate = document.getElementById('ticket-seat-row')
  const buttonTemplate = document.getElementById('ticket-seat-button')
  const selection = document.getElementById('ticket-seat-selection')
  const buttons = new Map()

  const zoneTemplate = document.getElementById('ticket-seat-zone')
  const priceLabels = seatZones.map(zone => {
    const group = zoneTemplate.content.firstElementChild.cloneNode(true)
    group.querySelector('[data-zone-name]').textContent = zone.name
    const rows = group.querySelector('[data-zone-rows]')
    for (const row of zone.rows) {
      const rowNode = rowTemplate.content.firstElementChild.cloneNode(true)
      rowNode.firstElementChild.textContent = row
      for (let index = 1; index <= seatsPerRow; index += 1) {
        if (index === seatsPerRow / 2 + 1) {
          const aisle = document.createElement('span')
          aisle.setAttribute('aria-hidden', 'true')
          rowNode.append(aisle)
        }
        const seat = row + index
        const button = buttonTemplate.content.firstElementChild.cloneNode(true)
        button.textContent = index
        buttons.set(seat, { row, index, button })
        button.addEventListener('click', () => onSelect(seat))
        rowNode.append(button)
      }
      rows.append(rowNode)
    }
    container.append(group)
    return group.querySelector('[data-zone-price]')
  })

  return function renderSeats(occupied, selected, max, busy, offers) {
    seatZones.forEach((zone, index) => {
      const offer = offers[zone.id]
      priceLabels[index].textContent = formatTicketPrice(offer.priceKopecks) + ' · осталось ' + offer.remaining
    })
    const selectedByZone = new Map()
    for (const seat of selected) {
      const zone = seatZoneId(seat)
      selectedByZone.set(zone, (selectedByZone.get(zone) ?? 0) + 1)
    }
    for (const [seat, { row, index, button }] of buttons) {
      const taken = occupied.has(seat)
      button.toggleAttribute('data-booked', taken)
      button.setAttribute('aria-label', 'Ряд ' + row + ', место ' + index + (taken ? ' (занято)' : ''))
      button.setAttribute('aria-pressed', String(selected.has(seat)))
      const zone = seatZoneId(seat)
      const zoneFull = (selectedByZone.get(zone) ?? 0) >= offers[zone].remaining
      button.disabled = busy || taken || (!selected.has(seat) && (selected.size >= max || zoneFull))
    }

    selection.textContent = selected.size
      ? 'Выбрано: ' + [...selected].sort().join(', ')
      : seatZones.every(zone => offers[zone.id].remaining === 0) || occupied.size === buttons.size ? 'Свободных мест на схеме нет.' : 'Выберите свободные места.'
  }
}
