export const defaultPriceKopecks = 150_000

const rubles = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  trailingZeroDisplay: 'stripIfInteger',
})

export function isTicketPrice(kopecks) {
  return Number.isSafeInteger(kopecks) && kopecks >= 0 && kopecks <= 9_999_999_999
}

export function formatTicketPrice(kopecks) {
  return rubles.format(kopecks / 100)
}
