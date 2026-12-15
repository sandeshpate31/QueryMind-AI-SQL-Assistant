import Editor, { type OnMount } from '@monaco-editor/react'
import clsx from 'clsx'
import type * as monacoNs from 'monaco-editor'
import { ClipboardPaste, Copy, Play, Scissors, TextSelect } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../context/AppContext'
import { useToast } from '../context/ToastContext'
import { defineThemes, registerSqlCompletion, setEditorSchema } from '../lib/monaco'
import { Spinner } from './ui'

type Props = {
  value: string
  onChange?: (v: string) => void
  onRun?: () => void
  readOnly?: boolean
  height?: number | string
  errorPosition?: number | null
  errorMessage?: string | null
  placeholder?: string
  className?: string
  streaming?: boolean
  onReady?: (insert: (text: string) => void) => void
}

export function SqlEditor({ value, onChange, onRun, readOnly, height = 260, errorPosition, errorMessage, placeholder, className, streaming, onReady }: Props) {
  const { resolvedTheme, schema } = useApp()
  const editorRef = useRef<monacoNs.editor.IStandaloneCodeEditor | null>(null)
  const monacoRef = useRef<typeof monacoNs | null>(null)
  const runRef = useRef(onRun)
  runRef.current = onRun
  const toast = useToast()
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('mousedown', close)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [menu])

  const selectedText = () => {
    const editor = editorRef.current
    const model = editor?.getModel()
    const sel = editor?.getSelection()
    if (!editor || !model || !sel) return { editor, model, sel, text: '' }
    return { editor, model, sel, text: model.getValueInRange(sel) }
  }

  const replaceSelection = (text: string) => {
    const { editor, sel } = selectedText()
    if (!editor || !sel) return
    editor.executeEdits('qm-menu', [{ range: sel, text, forceMoveMarkers: true }])
    editor.focus()
  }

  const actions = {
    cut: async () => {
      const { text } = selectedText()
      if (!text) return
      try {
        await navigator.clipboard.writeText(text)
        replaceSelection('')
      } catch {
        toast('error', 'Could not cut', 'Use Ctrl+X instead')
      }
    },
    copy: async () => {
      const { text, model, sel } = selectedText()
      const value = text || (model && sel ? model.getLineContent(sel.startLineNumber) : '')
      try {
        await navigator.clipboard.writeText(value)
      } catch {
        toast('error', 'Could not copy', 'Use Ctrl+C instead')
      }
      editorRef.current?.focus()
    },
    paste: async () => {
      try {
        const text = await navigator.clipboard.readText()
        if (text) replaceSelection(text)
      } catch {
        toast('error', 'The browser blocked pasting from the menu', 'Click in the editor and press Ctrl+V instead')
        editorRef.current?.focus()
      }
    },
    selectAll: () => {
      const { editor, model } = selectedText()
      if (!editor || !model) return
      editor.setSelection(model.getFullModelRange())
      editor.focus()
    },
  }

  useEffect(() => {
    setEditorSchema(schema)
  }, [schema])

  const mount: OnMount = (editor, monaco) => {
    editorRef.current = editor
    monacoRef.current = monaco
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current?.())
    onReady?.((text: string) => {
      const sel = editor.getSelection()
      const model = editor.getModel()
      if (!sel || !model) return
      const before = model.getValueInRange({ startLineNumber: sel.startLineNumber, startColumn: Math.max(1, sel.startColumn - 1), endLineNumber: sel.startLineNumber, endColumn: sel.startColumn })
      const pad = before && !/[\s(,.]/.test(before) ? ' ' : ''
      editor.executeEdits('qm-insert', [{ range: sel, text: pad + text, forceMoveMarkers: true }])
      editor.focus()
    })
  }

  useEffect(() => {
    const editor = editorRef.current
    const monaco = monacoRef.current
    const model = editor?.getModel()
    if (!editor || !monaco || !model) return
    if (errorPosition && errorPosition > 0 && errorMessage) {
      const pos = model.getPositionAt(errorPosition - 1)
      const word = model.getWordAtPosition(pos)
      monaco.editor.setModelMarkers(model, 'qm', [
        {
          startLineNumber: pos.lineNumber,
          startColumn: word?.startColumn ?? pos.column,
          endLineNumber: pos.lineNumber,
          endColumn: word?.endColumn ?? pos.column + 1,
          message: errorMessage,
          severity: monaco.MarkerSeverity.Error,
        },
      ])
    } else {
      monaco.editor.setModelMarkers(model, 'qm', [])
    }
  }, [errorPosition, errorMessage, value])

  useEffect(() => {
    if (streaming && editorRef.current) {
      const model = editorRef.current.getModel()
      if (model) editorRef.current.revealLine(model.getLineCount())
    }
  }, [value, streaming])

  const items = [
    { key: 'cut', label: 'Cut', hint: 'Ctrl+X', icon: Scissors, run: actions.cut, hidden: readOnly },
    { key: 'copy', label: 'Copy', hint: 'Ctrl+C', icon: Copy, run: actions.copy },
    { key: 'paste', label: 'Paste', hint: 'Ctrl+V', icon: ClipboardPaste, run: actions.paste, hidden: readOnly },
    { key: 'all', label: 'Select all', hint: 'Ctrl+A', icon: TextSelect, run: actions.selectAll },
    { key: 'run', label: 'Run query', hint: 'Ctrl+Enter', icon: Play, run: () => runRef.current?.(), hidden: !onRun },
  ].filter((i) => !i.hidden)

  return (
    <div
      className={clsx('relative overflow-hidden', className)}
      style={{ height }}
      onContextMenu={(e) => {
        e.preventDefault()
        setMenu({ x: Math.min(e.clientX, window.innerWidth - 220), y: Math.min(e.clientY, window.innerHeight - items.length * 34 - 16) })
      }}
    >
      <Editor
        value={value}
        onChange={(v) => onChange?.(v ?? '')}
        language="pgsql"
        theme={resolvedTheme === 'dark' ? 'qm-dark' : 'qm-light'}
        beforeMount={(m) => {
          defineThemes(m)
          registerSqlCompletion(m)
        }}
        onMount={mount}
        loading={<Spinner />}
        options={{
          readOnly,
          minimap: { enabled: false },
          fontFamily: "'JetBrains Mono', ui-monospace, Consolas, monospace",
          fontSize: 13,
          lineHeight: 21,
          fontLigatures: true,
          padding: { top: 14, bottom: 14 },
          scrollBeyondLastLine: false,
          renderLineHighlight: 'line',
          guides: { indentation: false },
          lineNumbersMinChars: 3,
          glyphMargin: false,
          folding: false,
          wordWrap: 'on',
          automaticLayout: true,
          tabSize: 2,
          smoothScrolling: true,
          cursorBlinking: 'smooth',
          cursorSmoothCaretAnimation: 'on',
          overviewRulerLanes: 0,
          hideCursorInOverviewRuler: true,
          scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8, useShadows: false },
          suggest: { showWords: false },
          quickSuggestions: { other: true, comments: false, strings: false },
          fixedOverflowWidgets: true,
          contextmenu: false,
        }}
      />
      {menu &&
        createPortal(
          <div
            role="menu"
            style={{ left: menu.x, top: menu.y }}
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed z-[150] w-[210px] overflow-hidden rounded-xl border border-line-strong bg-elevated p-1 shadow-2xl shadow-black/40"
          >
            {items.map((item) => (
              <button
                key={item.key}
                role="menuitem"
                onClick={() => {
                  setMenu(null)
                  void item.run()
                }}
                className="flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-fg/90 transition hover:bg-accent-soft hover:text-fg"
              >
                <item.icon className="size-3.5 text-subtle" />
                {item.label}
                <span className="ml-auto font-mono text-[10.5px] text-subtle">{item.hint}</span>
              </button>
            ))}
          </div>,
          document.body,
        )}
      {!value && placeholder && (
        <div className="pointer-events-none absolute top-[14px] left-[52px] font-mono text-[13px] text-subtle/70">{placeholder}</div>
      )}
    </div>
  )
}
