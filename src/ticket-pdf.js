import { jsPDF } from 'jspdf'

export function createTicketPdf(ticket, qr) {
  // Use browser fonts on canvas so Russian text renders without an external PDF font.
  const canvas = document.createElement('canvas')
  canvas.width = 1000
  canvas.height = 1040
  const context = canvas.getContext('2d')

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#100f10'
  context.fillRect(0, 0, canvas.width, 170)
  context.fillStyle = '#ff5055'
  context.fillRect(0, 170, canvas.width, 8)

  context.fillStyle = '#ffffff'
  context.font = 'bold 32px sans-serif'
  context.fillText('ALARM TICKETS', 64, 66)
  context.fillStyle = '#ff7276'
  context.font = 'bold 26px sans-serif'
  context.fillText('ДЕМОБИЛЕТ · НЕ ДЛЯ ВХОДА', 64, 123)

  context.fillStyle = '#100f10'
  context.font = 'bold 58px sans-serif'
  context.fillText(ticket.eventName, 64, 276, 872)

  context.font = '34px sans-serif'
  context.fillText(ticket.eventDate, 64, 344, 872)
  context.fillText(ticket.eventVenue, 64, 398, 872)

  context.font = 'bold 28px sans-serif'
  context.fillText(ticket.summary, 64, 466, 872)
  if (ticket.places) {
    context.font = '26px sans-serif'
    context.fillText(ticket.places, 64, 500, 872)
  }
  if (ticket.meetDetails) {
    context.font = '26px sans-serif'
    context.fillText(ticket.meetDetails, 64, 532, 872)
  }

  const offset = ticket.meetDetails ? 30 : 0
  context.fillStyle = '#dad7d7'
  context.fillRect(64, 516 + offset, 872, 2)

  context.drawImage(qr, (canvas.width - qr.width) / 2, 548 + offset)
  context.textAlign = 'center'
  context.fillStyle = '#100f10'
  context.font = '26px monospace'
  context.fillText(ticket.code, 500, 954 + offset)

  const pdf = new jsPDF({ unit: 'mm', format: [150, 156], compress: true })
  pdf.setProperties({ title: 'Alarm Tickets – ' + ticket.eventName })
  pdf.addImage(canvas, 'PNG', 0, 0, 150, 156)
  return pdf.output('blob')
}
