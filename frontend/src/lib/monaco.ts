import { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import type { Schema } from './types'

declare global {
  interface Window {
    MonacoEnvironment?: { getWorker: (id: string, label: string) => Worker }
  }
}

window.MonacoEnvironment = { getWorker: () => new EditorWorker() }
loader.config({ monaco })

let currentSchema: Schema | null = null
let registered = false

const KEYWORDS = [
  'SELECT', 'FROM', 'WHERE', 'JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN', 'FULL OUTER JOIN', 'ON', 'AND', 'OR',
  'NOT', 'IN', 'IS NULL', 'IS NOT NULL', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET', 'DISTINCT', 'AS',
  'UNION ALL', 'WITH', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'ASC', 'DESC', 'BETWEEN', 'LIKE', 'ILIKE', 'EXISTS',
]
const FUNCTIONS = [
  'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'ROUND', 'COALESCE', 'NULLIF', 'DATE_TRUNC', 'EXTRACT', 'TO_CHAR', 'NOW',
  'CURRENT_DATE', 'LOWER', 'UPPER', 'LENGTH', 'CONCAT', 'STRING_AGG', 'RANK', 'ROW_NUMBER', 'DENSE_RANK',
]

export function setEditorSchema(schema: Schema | null) {
  currentSchema = schema
}

export function defineThemes(m: typeof monaco) {
  m.editor.defineTheme('qm-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: 'a5a5ff', fontStyle: 'bold' },
      { token: 'operator.sql', foreground: 'a5a5ff' },
      { token: 'predefined.sql', foreground: '67b7ff' },
      { token: 'string', foreground: '86efac' },
      { token: 'string.sql', foreground: '86efac' },
      { token: 'number', foreground: 'fbbf24' },
      { token: 'comment', foreground: '5c6070', fontStyle: 'italic' },
      { token: 'identifier', foreground: 'e4e4ec' },
      { token: 'delimiter', foreground: '9a9cab' },
    ],
    colors: {
      'editor.background': '#0b0b10',
      'editor.foreground': '#e4e4ec',
      'editorLineNumber.foreground': '#3b3d4a',
      'editorLineNumber.activeForeground': '#9a9cab',
      'editor.lineHighlightBackground': '#ffffff07',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#7c7cff40',
      'editor.inactiveSelectionBackground': '#7c7cff22',
      'editorCursor.foreground': '#a5a5ff',
      'editorIndentGuide.background1': '#ffffff0a',
      'editorWidget.background': '#15151c',
      'editorWidget.border': '#ffffff14',
      'editorSuggestWidget.background': '#15151c',
      'editorSuggestWidget.border': '#ffffff14',
      'editorSuggestWidget.selectedBackground': '#7c7cff2a',
      'editorSuggestWidget.highlightForeground': '#a5a5ff',
      'scrollbarSlider.background': '#ffffff12',
      'scrollbarSlider.hoverBackground': '#ffffff22',
      'editorGutter.background': '#0b0b10',
    },
  })
  m.editor.defineTheme('qm-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: '4f46e5', fontStyle: 'bold' },
      { token: 'operator.sql', foreground: '4f46e5' },
      { token: 'predefined.sql', foreground: '2563eb' },
      { token: 'string', foreground: '047857' },
      { token: 'string.sql', foreground: '047857' },
      { token: 'number', foreground: 'b45309' },
    ],
    colors: {
      'editor.background': '#fbfbfd',
      'editorLineNumber.foreground': '#c4c5cf',
      'editor.lineHighlightBackground': '#5b5bf00a',
      'editor.lineHighlightBorder': '#00000000',
      'editorGutter.background': '#fbfbfd',
    },
  })
}

export function registerSqlCompletion(m: typeof monaco) {
  if (registered) return
  registered = true
  m.languages.registerCompletionItemProvider('pgsql', {
    triggerCharacters: ['.', ' '],
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position)
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      }
      const before = model.getValueInRange({
        startLineNumber: position.lineNumber,
        startColumn: Math.max(1, word.startColumn - 64),
        endLineNumber: position.lineNumber,
        endColumn: word.startColumn,
      })
      const K = m.languages.CompletionItemKind
      const tables = currentSchema?.tables ?? []
      const dotted = before.match(/([A-Za-z_][\w]*)\.$/)
      if (dotted) {
        const alias = dotted[1]!.toLowerCase()
        const text = model.getValue()
        const aliasMatch = new RegExp(`\\b(\\w+)\\s+(?:as\\s+)?${alias}\\b`, 'i').exec(text)
        const tableName = tables.find((t) => t.name === alias)?.name ?? aliasMatch?.[1]
        const table = tables.find((t) => t.name === tableName)
        if (table) {
          return {
            suggestions: table.columns.map((c) => ({
              label: c.name,
              kind: K.Field,
              detail: c.type + (c.is_primary_key ? ' · PK' : c.references ? ` → ${c.references.table}` : ''),
              insertText: c.name,
              range,
            })),
          }
        }
      }
      const suggestions: monaco.languages.CompletionItem[] = []
      tables.forEach((t) => {
        suggestions.push({ label: t.name, kind: K.Class, detail: `table · ${t.row_count} rows`, insertText: t.name, range, sortText: '1' + t.name })
        t.columns.forEach((c) =>
          suggestions.push({ label: c.name, kind: K.Field, detail: `${t.name}.${c.name} · ${c.type}`, insertText: c.name, range, sortText: '2' + c.name }),
        )
      })
      KEYWORDS.forEach((k) => suggestions.push({ label: k, kind: K.Keyword, insertText: k, range, sortText: '3' + k }))
      FUNCTIONS.forEach((f) =>
        suggestions.push({
          label: f,
          kind: K.Function,
          insertText: f === 'NOW' || f === 'CURRENT_DATE' ? f + (f === 'NOW' ? '()' : '') : `${f}($0)`,
          insertTextRules: m.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          range,
          sortText: '4' + f,
        }),
      )
      const seen = new Set<string>()
      return { suggestions: suggestions.filter((s) => (seen.has(String(s.label) + s.kind) ? false : (seen.add(String(s.label) + s.kind), true))) }
    },
  })
}
