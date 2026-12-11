import { buildDiffRows, type DiffRowKind } from './diffRows'
import './DiffView.css'

const SIGNS: Record<DiffRowKind, string> = { add: '+', del: '\u2212', same: '' }

/** A unified line diff with old and new line-number gutters. Shows the raw text, never rendered Markdown. */
export default function DiffView({ base, proposed }: { base: string; proposed: string }) {
  const rows = buildDiffRows(base, proposed)
  if (rows.length === 0) return <p className="diff-empty">No content</p>
  return (
    <div className="diff-view" role="table" aria-label="Changes">
      {rows.map((r, i) => (
        <div key={i} className={`diff-row diff-${r.kind}`} role="row">
          <span className="diff-no" role="cell">{r.oldNo}</span>
          <span className="diff-no" role="cell">{r.newNo}</span>
          <span className="diff-sign" role="cell" aria-label={r.kind === 'add' ? 'added' : r.kind === 'del' ? 'removed' : undefined}>
            {SIGNS[r.kind]}
          </span>
          <span className="diff-text" role="cell">{r.text}</span>
        </div>
      ))}
    </div>
  )
}
