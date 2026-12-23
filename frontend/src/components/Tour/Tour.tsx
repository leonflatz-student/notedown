import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { TIPS } from '../../lib/tips'
import type { Point, Rect } from '../../lib/viewport'
import './Tour.css'

const MARGIN = 14
const HIGHLIGHT_PADDING = 4

interface Layout {
  popup: Point
  highlight: Rect | null
}

/** To the right of the target, or to the left when there is no room; centered without a target. */
function place(target: string | undefined, popup: HTMLElement): Layout {
  const el = target ? document.querySelector(`[data-tour="${target}"]`) : null
  const { offsetWidth: width, offsetHeight: height } = popup
  if (!el) return { popup: { x: (innerWidth - width) / 2, y: (innerHeight - height) / 2 }, highlight: null }
  const r = el.getBoundingClientRect()
  const clamp = (v: number, max: number) => Math.max(MARGIN, Math.min(v, max - MARGIN))
  const fitsRight = r.right + MARGIN + width <= innerWidth - MARGIN
  return {
    popup: {
      x: clamp(fitsRight ? r.right + MARGIN : r.left - MARGIN - width, innerWidth - width),
      y: clamp(r.top + r.height / 2 - height / 2, innerHeight - height),
    },
    highlight: {
      x: r.left - HIGHLIGHT_PADDING,
      y: r.top - HIGHLIGHT_PADDING,
      width: r.width + 2 * HIGHLIGHT_PADDING,
      height: r.height + 2 * HIGHLIGHT_PADDING,
    },
  }
}

/** Walks through the tips one by one, pointing at the control each one is about. */
export default function Tour({ onClose }: { onClose(): void }) {
  const [step, setStep] = useState(0)
  const [layout, setLayout] = useState<Layout | null>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const tip = TIPS[step]
  const last = step === TIPS.length - 1

  useLayoutEffect(() => {
    const update = () => popupRef.current && setLayout(place(tip.target, popupRef.current))
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [tip])

  // Not before the first layout: the popup is hidden until then and can't take focus.
  const placed = layout !== null
  useEffect(() => {
    if (placed) nextRef.current?.focus()
  }, [placed, step])

  const next = () => (last ? onClose() : setStep(step + 1))
  const back = () => setStep(Math.max(0, step - 1))

  return (
    <div
      className="tour"
      tabIndex={-1} // clicks beside the popup keep the focus, and so the keyboard shortcuts, in here
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-title"
      aria-describedby="tour-text"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
        else if (e.key === 'ArrowRight' && !last) next()
        else if (e.key === 'ArrowLeft') back()
        else if (e.key === 'Tab') {
          // Keep focus on the tour's own buttons.
          const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)'))
          const at = buttons.indexOf(document.activeElement as HTMLElement)
          buttons[(at + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus()
          e.preventDefault()
        }
      }}
    >
      {/* The highlight's huge shadow dims everything around it; without a target the backdrop dims the page. */}
      {layout?.highlight ? (
        <div
          className="tour-highlight"
          style={{
            left: layout.highlight.x,
            top: layout.highlight.y,
            width: layout.highlight.width,
            height: layout.highlight.height,
          }}
        />
      ) : (
        <div className="tour-backdrop" />
      )}
      <div
        ref={popupRef}
        className="tour-popup"
        style={layout ? { left: layout.popup.x, top: layout.popup.y } : { visibility: 'hidden' }}
      >
        <h2 id="tour-title">{tip.title}</h2>
        <p id="tour-text">{tip.text}</p>
        <footer>
          <span className="tour-progress">
            {step + 1} of {TIPS.length}
          </span>
          {!last && (
            <button type="button" className="tour-skip" onClick={onClose}>
              Skip
            </button>
          )}
          <button type="button" className="button" disabled={step === 0} onClick={back}>
            Back
          </button>
          <button ref={nextRef} type="button" className="button primary" onClick={next}>
            {last ? 'Done' : 'Next'}
          </button>
        </footer>
      </div>
    </div>
  )
}
