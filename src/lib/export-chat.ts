type Message = { side: 'left' | 'right' } & ({ text: string } | { id: string })

const width = 440
const padding = 20
const lineHeight = 24
const stickerSize = 176
const font = '500 18px "DM Sans Variable", sans-serif'

// Wrap words first. Break long URLs and text without spaces only at grapheme boundaries.
function wrap(context: CanvasRenderingContext2D, text: string) {
  const fits = (value: string) => context.measureText(value).width <= 306
  const graphemes = new Intl.Segmenter()
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.match(/\S+\s*|\s+/gu) ?? []) {
      if (line && !fits(line + word)) {
        lines.push(line.trimEnd())
        line = ''
      }
      for (const { segment } of graphemes.segment(word)) {
        if (line && !fits(line + segment)) {
          lines.push(line.trimEnd())
          line = ''
        }
        line += segment
      }
    }
    lines.push(line.trimEnd())
  }
  return lines
}

async function layout(context: CanvasRenderingContext2D, item: Message) {
  const right = item.side === 'right'
  if ('id' in item) {
    const image = new Image()
    image.src = `/stickers/${item.id}.webp`
    await image.decode()
    return { image, right, height: stickerSize, size: stickerSize }
  }
  const lines = wrap(context, item.text)
  const size = Math.ceil(Math.max(...lines.map(line => context.measureText(line).width))) + 28
  return { lines, right, height: lines.length * lineHeight + 18, size }
}

export async function exportChat(items: readonly Message[], dark: boolean) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context || !items.length) throw new Error('No conversation to render')
  await document.fonts.load(font)
  context.font = font
  const entries = await Promise.all(items.map(item => layout(context, item)))
  const height = entries.reduce((total, entry) => total + entry.height + 12, padding * 2 - 12)
  // Bound canvas memory even with sixteen multiline messages.
  const scale = Math.min(2, 8192 / height)
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  context.fillStyle = dark ? '#172724' : '#f1ece2'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.scale(scale, scale)
  context.fillStyle = dark ? '#e0f9f719' : '#33291b1c'
  for (let y = 7; y < height; y += 14) {
    for (let x = 7; x < width; x += 14) context.fillRect(x, y, 1.5, 1.5)
  }
  context.font = font
  let top = padding
  for (const entry of entries) {
    const { right, size } = entry
    const left = right ? width - padding - size : padding
    if (entry.image) context.drawImage(entry.image, left, top, size, size)
    else {
      context.fillStyle = right ? '#d9fdd3' : '#fff'
      if (dark) context.fillStyle = right ? '#155c4b' : '#324942'
      context.beginPath()
      context.roundRect(left, top, size, entry.height, right ? [16, 3, 16, 16] : [3, 16, 16, 16])
      context.fill()
      context.fillStyle = dark ? '#fff' : '#211f25'
      entry.lines.forEach((line, index) => {
        context.fillText(line, left + 14, top + 27 + index * lineHeight)
      })
    }
    top += entry.height + 12
  }
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
  if (!blob) throw new Error('PNG unavailable')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'conversation.png'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
