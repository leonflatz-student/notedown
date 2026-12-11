import type { ReactNode } from 'react'
import './Island.css'

interface IslandProps {
  className?: string
  title?: string
  children?: ReactNode
}

/** A rounded panel on the darker app background. */
export default function Island({ className, title, children }: IslandProps) {
  return (
    <section className={className ? `island ${className}` : 'island'}>
      {title && <h2 className="island-title">{title}</h2>}
      {children}
    </section>
  )
}
