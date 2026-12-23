import { useEffect, useRef, type ReactNode } from 'react'
import Icon from '../Icon/Icon'
import './Modal.css'

interface ModalProps {
  title: string
  onClose(): void
  children: ReactNode
}

/** A native modal dialog: the browser keeps focus inside, handles Escape and gives focus back. */
export default function Modal({ title, onClose, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      // The panel covers the whole dialog, so only backdrop clicks hit the dialog element itself.
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-panel">
        <header className="modal-header">
          <h2>{title}</h2>
          <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>
            <Icon name="cross" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
