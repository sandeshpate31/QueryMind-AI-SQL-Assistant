import { Check, Copy } from 'lucide-react'
import { Fragment, useState, type ReactNode } from 'react'

type Block =
  | { kind: 'code'; lang: string; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'para'; text: string }

function parse(src: string): Block[] {
  const lines = src.replace(/\r/g, '').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const fence = line.match(/^\s*```\s*([\w+-]*)\s*$/)
    if (fence) {
      const body: string[] = []
      i++
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) body.push(lines[i++])
      i++
      blocks.push({ kind: 'code', lang: fence[1] || '', text: body.join('\n').replace(/\s+$/, '') })
      continue
    }
    const heading = line.match(/^\s*#{1,4}\s+(.*)$/)
    if (heading) {
      blocks.push({ kind: 'heading', text: heading[1] })
      i++
      continue
    }
    const item = line.match(/^\s*([-*•]|\d+[.)])\s+(.*)$/)
    if (item) {
      const ordered = /\d/.test(item[1])
      const items: string[] = []
      while (i < lines.length) {
        const m = lines[i].match(/^\s*([-*•]|\d+[.)])\s+(.*)$/)
        if (m && /\d/.test(m[1]) === ordered) {
          items.push(m[2])
          i++
        } else if (lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && items.length && !/^\s*```/.test(lines[i])) {
          items[items.length - 1] += ' ' + lines[i].trim()
          i++
        } else break
      }
      blocks.push({ kind: 'list', ordered, items })
      continue
    }
    if (!line.trim()) {
      i++
      continue
    }
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !/^\s*(```|#{1,4}\s|[-*•]\s|\d+[.)]\s)/.test(lines[i])) para.push(lines[i++])
    blocks.push({ kind: 'para', text: para.join('\n') })
  }
  return blocks
}

function inline(text: string): ReactNode {
  return text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2)
      return (
        <code key={i} className="rounded bg-panel-2 px-1 py-px font-mono text-[0.88em] text-accent-fg">
          {part.slice(1, -1)}
        </code>
      )
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4)
      return (
        <strong key={i} className="font-semibold text-fg">
          {part.slice(2, -2)}
        </strong>
      )
    return part.split('\n').map((p, j) => (
      <Fragment key={`${i}-${j}`}>
        {j > 0 && <br />}
        {p}
      </Fragment>
    ))
  })
}

function CodeBlock({ lang, text }: { lang: string; text: string }) {
  const [done, setDone] = useState(false)
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <div className="flex items-center justify-between bg-[#15151c] px-3 py-1 text-[11px] text-[#9a9aab]">
        <span className="font-mono">{lang || 'code'}</span>
        <button
          onClick={() =>
            navigator.clipboard.writeText(text).then(() => {
              setDone(true)
              setTimeout(() => setDone(false), 1200)
            })
          }
          className="inline-flex items-center gap-1 hover:text-white"
        >
          {done ? <Check className="size-3" /> : <Copy className="size-3" />}
        </button>
      </div>
      <pre className="scroll-thin overflow-x-auto bg-[#0b0b10] px-3 py-2.5 font-mono text-[12.5px] leading-relaxed text-[#e4e4ec]">{text}</pre>
    </div>
  )
}

export function Markdown({ text }: { text: string }) {
  const blocks = parse(text)
  return (
    <div className="space-y-2.5 text-[14.5px] leading-relaxed text-fg/90">
      {blocks.map((b, i) => {
        if (b.kind === 'code') return <CodeBlock key={i} lang={b.lang} text={b.text} />
        if (b.kind === 'heading') return <div key={i} className="pt-1 font-semibold text-fg">{inline(b.text)}</div>
        if (b.kind === 'list') {
          const Tag = b.ordered ? 'ol' : 'ul'
          return (
            <Tag key={i} className={b.ordered ? 'list-decimal space-y-1 pl-5' : 'list-disc space-y-1 pl-5'}>
              {b.items.map((it, j) => (
                <li key={j}>{inline(it)}</li>
              ))}
            </Tag>
          )
        }
        return <p key={i}>{inline(b.text)}</p>
      })}
    </div>
  )
}
