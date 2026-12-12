import { readEvents, watchEvents } from './event-store.js'
import { orderTotal } from './ticket-options.js'
import { formatTicketPrice } from './ticket-price.js'

const period = document.getElementById('analytics-period')
const metric = document.getElementById('analytics-metric')
const barList = document.getElementById('analytics-bars')
const valueTemplate = document.getElementById('analytics-value-template')
const occupancyTemplate = document.getElementById('analytics-occupancy-template')
const eventTemplate = document.getElementById('analytics-event-template')
const numberLabel = new Intl.NumberFormat('ru-RU')
const compactRubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', notation: 'compact' })
const percentLabel = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 1 })
const bucketOptions = {
  day: { day: 'numeric', month: 'short' },
  month: { month: 'short', year: '2-digit' },
  year: { year: 'numeric' },
}
const captions = { day: 'По дням', month: 'По месяцам', year: 'По годам' }
const emptyTotals = () => ({ revenue: 0, orders: 0, tickets: 0 })
let trend = { buckets: [], unit: 'day' }

function startOfDay(date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime()
}

function setText(id, text) {
  document.getElementById(id).textContent = text
}

function renderAnalytics() {
  const days = Number(period.value)
  const now = new Date()
  const start = days ? startOfDay(now, 1 - days) : -Infinity
  const end = days ? startOfDay(now, 1) : Infinity
  const byDay = new Map()
  const events = []
  const allEvents = readEvents()
  let orders = 0
  let tickets = 0
  let revenue = 0
  let legacyTickets = 0

  for (const event of allEvents) {
    const summary = { name: event.name, orders: 0, tickets: 0, revenue: 0 }
    let recorded = 0
    for (const order of event.demoOrders) {
      recorded += order.quantity
      const date = new Date(order.createdAt)
      if (date.getTime() < start || date.getTime() >= end) continue

      const amount = orderTotal(order)
      const day = startOfDay(date)
      const dayTotals = byDay.get(day) ?? emptyTotals()
      dayTotals.orders += 1
      dayTotals.tickets += order.quantity
      dayTotals.revenue += amount
      byDay.set(day, dayTotals)
      summary.orders += 1
      summary.tickets += order.quantity
      summary.revenue += amount
    }
    legacyTickets += Math.max(0, event.ticketsSold - recorded)
    if (!summary.orders) continue
    events.push(summary)
    orders += summary.orders
    tickets += summary.tickets
    revenue += summary.revenue
  }

  setText('analytics-revenue', formatTicketPrice(revenue))
  setText('analytics-orders', numberLabel.format(orders))
  setText('analytics-tickets', numberLabel.format(tickets))
  setText('analytics-average', orders ? formatTicketPrice(Math.round(revenue / orders)) : '—')

  const legacy = document.getElementById('analytics-legacy')
  legacy.hidden = !legacyTickets
  legacy.textContent = legacyTickets
    ? 'До появления истории оформлено билетов: ' + numberLabel.format(legacyTickets) + '. Их даты и суммы не сохранены.'
    : ''

  trend = makeTrend(byDay, days ? { start, end: startOfDay(now) } : null)
  renderTrend()
  renderOccupancy(allEvents)
  renderEvents(events)
}

function bucketStart(date, unit) {
  if (unit === 'year') return new Date(date.getFullYear(), 0, 1).getTime()
  if (unit === 'month') return new Date(date.getFullYear(), date.getMonth(), 1).getTime()
  return startOfDay(date)
}

function nextBucket(day, unit) {
  const date = new Date(day)
  if (unit === 'year') return new Date(date.getFullYear() + 1, 0, 1).getTime()
  if (unit === 'month') return new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime()
  return startOfDay(date, 1)
}

function makeTrend(byDay, periodRange) {
  if (!byDay.size) return { buckets: [], unit: 'day' }
  const days = [...byDay.keys()].sort((left, right) => left - right)
  const { start, end } = periodRange ?? { start: days[0], end: days.at(-1) }
  const unit = end < startOfDay(new Date(start), 31) ? 'day'
    : end < startOfDay(new Date(start), 730) ? 'month' : 'year'
  const bucketTotals = new Map()

  for (const [day, totals] of byDay) {
    const date = bucketStart(new Date(day), unit)
    const bucket = bucketTotals.get(date) ?? emptyTotals()
    for (const key of ['revenue', 'orders', 'tickets']) bucket[key] += totals[key]
    bucketTotals.set(date, bucket)
  }

  const buckets = []
  for (let date = bucketStart(new Date(start), unit); date <= end; date = nextBucket(date, unit)) {
    buckets.push({ date, ...(bucketTotals.get(date) ?? emptyTotals()) })
  }
  return { buckets, unit }
}

function renderTrend() {
  const { buckets, unit } = trend
  const hasOrders = buckets.length > 0
  document.getElementById('analytics-plot').hidden = !hasOrders
  document.getElementById('analytics-trend-empty').hidden = hasOrders
  setText('analytics-trend-caption', hasOrders ? captions[unit] : '')
  if (!hasOrders) return

  const key = metric.value
  const formatValue = key === 'revenue' ? formatTicketPrice : value => numberLabel.format(value)
  const axisValue = key === 'revenue'
    ? value => compactRubles.format(value / 100)
    : value => numberLabel.format(value)
  const max = Math.max(0, ...buckets.map(bucket => bucket[key]))
  setText('analytics-scale-max', max ? axisValue(max) : '')
  setText('analytics-scale-zero', axisValue(0))
  const shortDate = new Intl.DateTimeFormat('ru-RU', bucketOptions[unit])
  const fullDate = new Intl.DateTimeFormat('ru-RU', { ...bucketOptions[unit], year: 'numeric' })

  barList.replaceChildren(...buckets.map(bucket => {
    const column = document.createElement('div')
    column.className = 'min-w-0 flex-1'
    column.style.height = (max ? bucket[key] / max * 100 : 0) + '%'
    column.title = fullDate.format(bucket.date) + ' · ' + formatValue(bucket[key])
    const bar = document.createElement('div')
    bar.className = 'mx-auto h-full max-w-12 rounded-t-sm bg-[#ff5055]'
    column.append(bar)
    return column
  }))

  const ticks = buckets.length > 4 ? [0, Math.floor((buckets.length - 1) / 2), buckets.length - 1]
    : [...new Set([0, buckets.length - 1])]
  document.getElementById('analytics-axis').replaceChildren(...ticks.map(index => {
    const tick = document.createElement('span')
    tick.className = 'only:mx-auto'
    tick.textContent = shortDate.format(buckets[index].date)
    return tick
  }))
  document.getElementById('analytics-trend-values').replaceChildren(...buckets.map(bucket => {
    const row = valueTemplate.content.firstElementChild.cloneNode(true)
    row.querySelector('[data-field="date"]').textContent = fullDate.format(bucket.date)
    row.querySelector('[data-field="value"]').textContent = formatValue(bucket[key])
    return row
  }))
}

function renderOccupancy(events) {
  const occupancy = events.map(event => ({
    ...event,
    fraction: event.ticketLimit ? event.ticketsSold / event.ticketLimit : null,
  })).sort((left, right) => (right.fraction ?? -1) - (left.fraction ?? -1))
  document.getElementById('analytics-occupancy-empty').hidden = occupancy.length > 0
  document.getElementById('analytics-occupancy').replaceChildren(...occupancy.map(event => {
    const row = occupancyTemplate.content.firstElementChild.cloneNode(true)
    row.querySelector('[data-field="name"]').textContent = event.name
    const count = numberLabel.format(event.ticketsSold) + ' / ' + numberLabel.format(event.ticketLimit)
    row.querySelector('[data-field="capacity"]').textContent =
      event.fraction === null ? count : count + ' · ' + percentLabel.format(event.fraction)
    row.querySelector('[data-field="bar"]').style.width = ((event.fraction ?? 0) * 100) + '%'
    return row
  }))
}

function renderEvents(events) {
  events.sort((left, right) => right.revenue - left.revenue || right.tickets - left.tickets ||
    left.name.localeCompare(right.name, 'ru'))
  document.getElementById('analytics-events-empty').hidden = events.length > 0
  document.getElementById('analytics-event-rows').replaceChildren(...events.map(event => {
    const row = eventTemplate.content.firstElementChild.cloneNode(true)
    row.querySelector('[data-field="name"]').textContent = event.name
    row.querySelector('[data-field="orders"]').textContent = numberLabel.format(event.orders)
    row.querySelector('[data-field="tickets"]').textContent = numberLabel.format(event.tickets)
    row.querySelector('[data-field="revenue"]').textContent = formatTicketPrice(event.revenue)
    return row
  }))
}

period.addEventListener('change', renderAnalytics)
metric.addEventListener('change', renderTrend)
period.disabled = false
renderAnalytics()
watchEvents(renderAnalytics)
