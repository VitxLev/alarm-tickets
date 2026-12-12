const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const maxFileBytes = 10 * 1024 * 1024
const maxEncodedLength = 420_000

export async function preparePoster(file) {
  if (!allowedTypes.has(file.type) || file.size > maxFileBytes) {
    throw new Error('Выберите файл JPG, PNG или WebP размером до 10 МБ.')
  }

  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('Не удалось открыть изображение. Попробуйте другой файл.')
  }

  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    // Keep each poster small enough to share the demo's browser storage with other events.
    for (const maxSide of [1200, 960, 720, 540]) {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

      let src = canvas.toDataURL('image/webp', 0.82)
      if (!src.startsWith('data:image/webp;')) {
        context.globalCompositeOperation = 'destination-over'
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, canvas.width, canvas.height)
        src = canvas.toDataURL('image/jpeg', 0.82)
      }
      if (src.length <= maxEncodedLength) {
        return { src, width: canvas.width, height: canvas.height }
      }
    }
    throw new Error('Не удалось уменьшить изображение. Попробуйте файл меньшего размера.')
  } finally {
    bitmap.close()
  }
}
