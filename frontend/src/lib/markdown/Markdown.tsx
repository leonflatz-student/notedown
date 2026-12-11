import { memo } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkTags from './remarkTags'
import './Markdown.css'

const PLUGINS = [remarkGfm, remarkTags]

// Links leave the app in a new tab, so a note's rendered view (and the canvas state) stays where it is.
const COMPONENTS: Components = {
  a: ({ node, ...props }) => {
    void node
    return <a {...props} target="_blank" rel="noopener noreferrer" />
  },
}

/** Renders Markdown to React elements (no raw HTML). `#tag` becomes a pill. */
function Markdown({ source }: { source: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={PLUGINS} components={COMPONENTS}>{source}</ReactMarkdown>
    </div>
  )
}

export default memo(Markdown)
