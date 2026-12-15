import clsx from 'clsx'
import { ArrowLeft, ArrowRight, Database, Eye, GitFork, KeyRound, Link2, RefreshCw, Search, Sparkles, TableProperties } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ErDiagram } from '../components/explorer/ErDiagram'
import { ResultsTable } from '../components/results/ResultsTable'
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, Skeleton } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import type { ResultSet } from '../lib/types'
import { typeHint } from '../components/Tips'

export default function Explorer() {
  const { schema, schemaError, schemaLoading, refreshSchema, health } = useApp()
  const navigate = useNavigate()
  const [selected, setSelected] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const [preview, setPreview] = useState<{ table: string; data?: ResultSet; error?: string } | null>(null)

  useEffect(() => {
    if (!selected && schema?.tables.length) setSelected(schema.tables.find((t) => t.name === 'orders')?.name ?? schema.tables[0]!.name)
  }, [schema, selected])

  useEffect(() => {
    if (!selected) return
    setPreview({ table: selected })
    api.preview(selected, 20).then(
      (data) => setPreview({ table: selected, data }),
      (e) => setPreview({ table: selected, error: (e as Error).message }),
    )
  }, [selected])

  const table = schema?.tables.find((t) => t.name === selected) ?? null
  const list = useMemo(() => (schema?.tables ?? []).filter((t) => t.name.includes(filter.toLowerCase())), [schema, filter])
  const db = health?.database

  if (schemaError && !schema) {
    return (
      <Card>
        <EmptyState icon={Database} title="Could not load the schema" body={schemaError} action={<Button icon={RefreshCw} onClick={() => refreshSchema(true)}>Try again</Button>} />
      </Card>
    )
  }

  return (
    <div>
      <PageHeader
        title="Database Explorer"
        description={
          db ? (
            <span>
              Connected to <span className="font-mono text-fg">{db.name}</span> on {db.host}:{db.port} as <span className="font-mono">{db.user}</span>
              {db.server_version && ` · PostgreSQL ${db.server_version.split(' ')[0]}`}
            </span>
          ) : (
            'Tables, columns, keys and relationships of the connected database'
          )
        }
        actions={
          <Button icon={RefreshCw} loading={schemaLoading} onClick={() => refreshSchema(true)}>
            Refresh schema
          </Button>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <Card className="h-fit overflow-hidden">
          <div className="border-b border-line p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle" />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Find a table"
                className="focus-ring h-8 w-full rounded-lg border border-line bg-panel-2 pr-2 pl-8 text-xs placeholder:text-subtle"
              />
            </div>
          </div>
          <div className="p-1.5">
            {!schema && Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="m-1 h-8" />)}
            {list.map((t) => (
              <button
                key={t.name}
                onClick={() => setSelected(t.name)}
                data-tip={`${t.name}: ${t.row_count.toLocaleString('en-IN')} rows, ${t.columns.length} columns. Click to open`}
                className={clsx(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition',
                  selected === t.name ? 'bg-accent-soft text-fg' : 'text-muted hover:bg-panel-2 hover:text-fg',
                )}
              >
                <TableProperties className={clsx('size-4', selected === t.name ? 'text-accent' : 'text-subtle')} />
                <span className="truncate font-mono text-[12.5px]">{t.name}</span>
                <span className="ml-auto text-[11px] text-subtle tabular-nums">{t.row_count.toLocaleString('en-IN')}</span>
              </button>
            ))}
            {schema && !list.length && <div className="px-3 py-4 text-xs text-subtle">No table matches "{filter}"</div>}
          </div>
        </Card>

        <div className="min-w-0 space-y-5">
          {schema && !schema.tables.length && (
            <Card>
              <EmptyState
                icon={Database}
                title={`${schema.database} has no tables yet`}
                body="Turn on Write mode in Settings and ask the chat to create one, for example: create a students table with name, roll number and marks."
                action={<Button variant="primary" icon={Sparkles} onClick={() => navigate('/')}>Open chat</Button>}
              />
            </Card>
          )}
          {schema && schema.tables.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader icon={GitFork} title="Relationships" subtitle={`${schema.tables.length} tables · ${schema.relationships.length} foreign keys · click a table to inspect it`} />
              <ErDiagram schema={schema} selected={selected} onSelect={setSelected} />
            </Card>
          )}

          {table && (
            <>
              <Card className="overflow-hidden">
                <CardHeader
                  icon={TableProperties}
                  title={<span className="font-mono">{table.name}</span>}
                  subtitle={table.comment ?? `${table.kind === 'view' ? 'View' : 'Table'} in schema public`}
                  actions={
                    <>
                      <Badge>{table.row_count.toLocaleString('en-IN')} rows</Badge>
                      <Badge>{table.columns.length} columns</Badge>
                      <Button size="sm" icon={Sparkles} onClick={() => navigate('/', { state: { ask: `Show 20 rows from ${table.name}` } })}>
                        Ask about it
                      </Button>
                    </>
                  }
                />
                <div className="scroll-thin overflow-x-auto">
                  <table className="w-full text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b border-line bg-panel-2 text-[11px] text-subtle uppercase">
                        <th className="px-4 py-2 font-medium tracking-wide">Column</th>
                        <th className="px-4 py-2 font-medium tracking-wide">Type</th>
                        <th className="px-4 py-2 font-medium tracking-wide">Nullable</th>
                        <th className="px-4 py-2 font-medium tracking-wide">Keys</th>
                        <th className="px-4 py-2 font-medium tracking-wide">Default / values</th>
                      </tr>
                    </thead>
                    <tbody>
                      {table.columns.map((c) => (
                        <tr key={c.name} className="border-b border-line/70 last:border-0 hover:bg-panel-2/50">
                          <td className="px-4 py-2.5 font-mono font-medium">{c.name}</td>
                          <td className="px-4 py-2.5 font-mono text-electric" data-tip={typeHint(c.type)}>{c.type}</td>
                          <td className="px-4 py-2.5 text-muted" data-tip={c.nullable ? 'This column can be left empty (NULL)' : 'Every row must have a value here'}>
                            {c.nullable ? 'yes' : <span className="text-fg">NOT NULL</span>}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              {c.is_primary_key && (
                                <span data-tip="Primary key: a unique id for every row of this table">
                                  <Badge tone="warn" icon={KeyRound}>
                                    PK
                                  </Badge>
                                </span>
                              )}
                              {c.references && (
                                <button
                                  onClick={() => setSelected(c.references!.table)}
                                  data-tip={`Foreign key: holds an id from ${c.references.table}, linking the two tables. Click to open ${c.references.table}`}
                                >
                                  <Badge tone="electric" icon={Link2}>
                                    FK → {c.references.table}.{c.references.column}
                                  </Badge>
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="max-w-[320px] truncate px-4 py-2.5 font-mono text-[11.5px] text-subtle" title={c.sample_values?.join(', ') ?? c.default ?? ''}>
                            {c.sample_values ? c.sample_values.join(', ') : c.default ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <div className="grid gap-5 md:grid-cols-2">
                <Card>
                  <CardHeader icon={ArrowRight} title="References" subtitle="Tables this table points to" />
                  <div className="space-y-1.5 p-3">
                    {!table.foreign_keys.length && <div className="px-1 py-2 text-xs text-subtle">No foreign keys</div>}
                    {table.foreign_keys.map((f) => (
                      <button key={f.column} onClick={() => setSelected(f.table)} className="flex w-full items-center gap-2 rounded-lg border border-line bg-panel-2/50 px-3 py-2 text-left font-mono text-[12px] transition hover:border-accent/40">
                        <span>{table.name}.{f.column}</span>
                        <ArrowRight className="size-3.5 text-accent" />
                        <span className="text-electric">{f.table}.{f.ref_column}</span>
                      </button>
                    ))}
                  </div>
                </Card>
                <Card>
                  <CardHeader icon={ArrowLeft} title="Referenced by" subtitle="Tables that point to this table" />
                  <div className="space-y-1.5 p-3">
                    {!table.referenced_by.length && <div className="px-1 py-2 text-xs text-subtle">No other table references this one</div>}
                    {table.referenced_by.map((r) => (
                      <button key={r.table + r.column} onClick={() => setSelected(r.table)} className="flex w-full items-center gap-2 rounded-lg border border-line bg-panel-2/50 px-3 py-2 text-left font-mono text-[12px] transition hover:border-accent/40">
                        <span className="text-electric">{r.table}.{r.column}</span>
                        <ArrowRight className="size-3.5 text-accent" />
                        <span>{table.name}</span>
                      </button>
                    ))}
                  </div>
                </Card>
              </div>

              <Card className="overflow-hidden">
                <CardHeader icon={Eye} title="Data preview" subtitle={`First 20 rows of ${table.name}`} />
                {preview?.table === table.name && preview.data ? (
                  <ResultsTable columns={preview.data.columns} rows={preview.data.rows} compact maxHeight={380} />
                ) : preview?.error ? (
                  <div className="p-4 text-xs text-bad">{preview.error}</div>
                ) : (
                  <div className="space-y-2 p-4">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Skeleton key={i} className="h-6" />
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
