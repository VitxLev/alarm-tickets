import QRCode from 'qrcode'

const cellSize = 10
const quietZone = 4
const cornerRadius = cellSize * 0.44

export function drawTicketQr(canvas, code) {
  const { modules } = QRCode.create(code, { errorCorrectionLevel: 'Q' })
  const { size } = modules
  canvas.width = canvas.height = (size + quietZone * 2) * cellSize
  const context = canvas.getContext('2d')

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)

  const isDark = (row, col) =>
    row >= 0 && col >= 0 && row < size && col < size && modules.get(row, col)

  context.fillStyle = '#8b1725'
  context.beginPath()
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (!modules.get(row, col)) continue

      const x = (col + quietZone) * cellSize
      const y = (row + quietZone) * cellSize
      const finder = (row < 7 && (col < 7 || col >= size - 7)) ||
        (row >= size - 7 && col < 7)
      if (finder) {
        context.fillRect(x, y, cellSize, cellSize)
        continue
      }

      // Shared edges stay flush. A single fill avoids seams between adjacent cells.
      const top = isDark(row - 1, col)
      const right = isDark(row, col + 1)
      const bottom = isDark(row + 1, col)
      const left = isDark(row, col - 1)
      context.roundRect(x, y, cellSize, cellSize, [
        top || left ? 0 : cornerRadius,
        top || right ? 0 : cornerRadius,
        bottom || right ? 0 : cornerRadius,
        bottom || left ? 0 : cornerRadius,
      ])
    }
  }
  context.fillStyle = '#100f10'
  context.fill()
}
