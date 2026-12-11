import { diffLines } from 'diff'

export type DiffRowKind = 'add' | 'del' | 'same'

export interface DiffRow {
  kind: DiffRowKind
  /** 1-based line number in the base text; null for added lines. */
  oldNo: number | null
  /** 1-based line number in the proposed text; null for removed lines. */
  newNo: number | null
  text: string
}

/** Splits a change's value into lines, dropping the empty string a final newline leaves behind. */
function splitLines(value: string): string[] {
  if (value === '') return []
  const lines = value.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

/** A unified line diff of base against proposed, one row per line. */
export function buildDiffRows(base: string, proposed: string): DiffRow[] {
  const rows: DiffRow[] = []
  let oldNo = 1
  let newNo = 1
  for (const change of diffLines(base, proposed)) {
    for (const text of splitLines(change.value)) {
      if (change.added) rows.push({ kind: 'add', oldNo: null, newNo: newNo++, text })
      else if (change.removed) rows.push({ kind: 'del', oldNo: oldNo++, newNo: null, text })
      else rows.push({ kind: 'same', oldNo: oldNo++, newNo: newNo++, text })
    }
  }
  return rows
}
