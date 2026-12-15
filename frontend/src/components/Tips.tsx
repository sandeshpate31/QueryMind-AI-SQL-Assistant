import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

type Tip = { text: string; x: number; y: number; below: boolean }

export function typeHint(type: string): string {
  const t = type.toLowerCase()
  const size = t.match(/\((\d+)(?:,\s*(\d+))?\)/)
  if (/^(character varying|varchar)/.test(t)) return size ? `Text, up to ${size[1]} characters` : 'Text'
  if (/^(char|character|bpchar)/.test(t)) return 'Fixed-length text'
  if (t === 'text') return 'Text of any length'
  if (/^(integer|int|int4|serial)/.test(t)) return 'Whole number'
  if (/^(bigint|int8|bigserial)/.test(t)) return 'Large whole number'
  if (/^(smallint|int2)/.test(t)) return 'Small whole number'
  if (/^(numeric|decimal)/.test(t)) return size?.[2] ? `Exact decimal number with ${size[2]} digits after the point` : 'Exact decimal number'
  if (/^(real|double|float)/.test(t)) return 'Decimal number (approximate)'
  if (/^bool/.test(t)) return 'Yes or no (true / false)'
  if (t === 'date') return 'Calendar date'
  if (/^timestamp/.test(t)) return 'Date and time'
  if (/^time/.test(t)) return 'Time of day'
  if (/^json/.test(t)) return 'JSON data'
  if (t === 'uuid') return 'Unique id (UUID)'
  return type
}

export function GlobalTips() {
  const [tip, setTip] = useState<Tip | null>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let current: Element | null = null

    const clear = () => {
      clearTimeout(timer)
      current = null
      setTip(null)
    }

    const over = (e: MouseEvent) => {
      const target = e.target as Element | null
      const el = target?.closest?.('[data-tip],[title]') ?? null
      if (el === current) return
      clearTimeout(timer)
      setTip(null)
      current = el
      if (!el) return
      const title = el.getAttribute('title')
      if (title !== null) {
        if (title) el.setAttribute('data-tip', title)
        el.removeAttribute('title')
      }
      const text = el.getAttribute('data-tip')
      if (!text) return
      timer = setTimeout(() => {
        if (!el.isConnected || current !== el) return
        const r = el.getBoundingClientRect()
        const below = el.getAttribute('data-tip-side') === 'bottom' || r.top < 80
        setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below })
      }, 280)
    }

    document.addEventListener('mouseover', over)
    document.addEventListener('mousedown', clear)
    document.addEventListener('keydown', clear)
    window.addEventListener('scroll', clear, true)
    window.addEventListener('blur', clear)
    return () => {
      document.removeEventListener('mouseover', over)
      document.removeEventListener('mousedown', clear)
      document.removeEventListener('keydown', clear)
      window.removeEventListener('scroll', clear, true)
      window.removeEventListener('blur', clear)
      clearTimeout(timer)
    }
  }, [])

  if (!tip) return null
  const x = Math.min(Math.max(tip.x, 150), window.innerWidth - 150)
  return createPortal(
    <div
      role="tooltip"
      style={{ left: x, top: tip.y }}
      className={`pointer-events-none fixed z-[200] max-w-[280px] -translate-x-1/2 ${tip.below ? '' : '-translate-y-full'} rounded-lg border border-white/10 bg-[#17171f] px-2.5 py-1.5 text-[12px] leading-snug whitespace-pre-line text-[#ececf2] shadow-xl shadow-black/30`}
    >
      {tip.text}
    </div>,
    document.body,
  )
}
