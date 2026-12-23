import type { ReactNode } from 'react'
import './Island.css'

interface IslandProps {
  className?: string
  /** Accessible name; the panel shows no heading. */
  label?: string
  children?: ReactNode
}

/** A rounded panel on the darker app background. */
export default function Island({ className, label, children }: IslandProps) {
  return (
    <section className={className ? `island ${className}` : 'island'} aria-label={label}>
      {children}
    </section>
  )
}
