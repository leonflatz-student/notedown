import { memo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkTags from './remarkTags'
import './Markdown.css'

const PLUGINS = [remarkGfm, remarkTags]

/** Renders Markdown to React elements (no raw HTML). `#tag` becomes a pill. */
function Markdown({ source }: { source: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={PLUGINS}>{source}</ReactMarkdown>
    </div>
  )
}

export default memo(Markdown)
