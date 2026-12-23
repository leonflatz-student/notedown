/** Minimal mdast shapes: just what this plugin touches. */
interface MdNode {
  type: string
  value?: string
  children?: MdNode[]
  data?: { hName?: string; hProperties?: Record<string, unknown> }
}

/** A '#tag' at the start or after whitespace; group 2 is its name. */
export const TAG = /(^|\s)#([\p{L}\p{N}_\-/]+)/gu

function splitText(value: string): MdNode[] | null {
  const out: MdNode[] = []
  let last = 0
  for (const m of value.matchAll(TAG)) {
    const start = m.index + m[1].length // position of '#'
    if (start > last) out.push({ type: 'text', value: value.slice(last, start) })
    out.push({
      type: 'tag',
      data: { hName: 'span', hProperties: { className: ['tag'] } },
      children: [{ type: 'text', value: `#${m[2]}` }],
    })
    last = start + 1 + m[2].length
  }
  if (out.length === 0) return null
  if (last < value.length) out.push({ type: 'text', value: value.slice(last) })
  return out
}

function transform(node: MdNode): void {
  const children = node.children
  if (!children) return // code and inlineCode are leaves without children: left untouched
  const next: MdNode[] = []
  for (const child of children) {
    if (child.type === 'text' && child.value) {
      next.push(...(splitText(child.value) ?? [child]))
    } else {
      transform(child)
      next.push(child)
    }
  }
  node.children = next
}

/** remark plugin: turns `#tag` in text into `<span class="tag">`, never inside code. */
export default function remarkTags() {
  return (tree: MdNode) => transform(tree)
}
