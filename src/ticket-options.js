export const seatZones = [
  { name: 'VIP', rows: ['А'], percent: 200 },
  { name: 'Ближе к сцене', rows: ['Б', 'В'], percent: 140 },
  { name: 'Обычные места', rows: ['Г', 'Д', 'Е'], percent: 100 },
]

export function optionPrice(base, percent) {
  return Math.round(base * percent / 100)
}

export function orderOptions(base, count, seats, meetCount) {
  const lines = []
  if (seats.length) {
    for (const zone of seatZones) {
      const quantity = seats.filter(seat => zone.rows.includes(seat[0])).length
      if (quantity) lines.push({ name: zone.name, quantity, unitPriceKopecks: optionPrice(base, zone.percent) })
    }
  } else if (count) {
    lines.push({ name: 'Танцпол', quantity: count, unitPriceKopecks: base })
  }

  if (meetCount) {
    lines.push({ name: 'Митгрит', quantity: meetCount, unitPriceKopecks: meetPrice(base) })
  }
  return lines
}

export function meetPrice(base) {
  return optionPrice(base, 50)
}

export function orderTotal(order) {
  if (Array.isArray(order.lines) && order.lines.length && order.lines.every(line =>
    Number.isSafeInteger(line?.quantity) && line.quantity > 0 &&
    Number.isSafeInteger(line.unitPriceKopecks) && line.unitPriceKopecks >= 0)) {
    return order.lines.reduce((total, line) => total + line.quantity * line.unitPriceKopecks, 0)
  }
  return order.quantity * order.unitPriceKopecks
}
