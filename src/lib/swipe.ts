const distance = 48

/**
 * Calls `move(1)` for a swipe to the left and `move(-1)` for a swipe to the right on touch and pen.
 * Vertical scrolling still works; the arrow buttons and keys stay the main controls.
 */
export function setupSwipe(area: HTMLElement, move: (step: number) => void) {
  let start: { id: number; x: number; y: number } | undefined
  area.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' || !event.isPrimary) return
    start = { id: event.pointerId, x: event.clientX, y: event.clientY }
  })
  area.addEventListener('pointerup', event => {
    if (!start || event.pointerId !== start.id) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    start = undefined
    if (Math.abs(dx) >= distance && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1)
  })
  area.addEventListener('pointercancel', () => {
    start = undefined
  })
}
