import clsx from 'clsx'
import { LoaderCircle, type LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md'

export function Button({
  variant = 'secondary',
  size = 'md',
  icon: Icon,
  loading,
  children,
  className,
  kbd,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; icon?: LucideIcon; loading?: boolean; kbd?: string }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={clsx(
        'focus-ring inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-all duration-150 select-none disabled:cursor-not-allowed disabled:opacity-45',
        size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8.5 px-3 text-[13px]',
        variant === 'primary' &&
          'bg-accent text-white shadow-[0_1px_0_rgb(255_255_255/0.2)_inset,0_6px_18px_-6px_var(--qm-accent)] hover:brightness-110 active:brightness-95',
        variant === 'secondary' && 'border border-line-strong bg-panel-2 text-fg hover:border-line-strong hover:bg-elevated',
        variant === 'ghost' && 'text-muted hover:bg-panel-2 hover:text-fg',
        variant === 'danger' && 'border border-bad/25 bg-bad/10 text-bad hover:bg-bad/15',
        className,
      )}
    >
      {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : Icon ? <Icon className="size-3.5" /> : null}
      {children}
      {kbd && <Kbd className={variant === 'primary' ? 'border-white/25 bg-white/10 text-white/80' : ''}>{kbd}</Kbd>}
    </button>
  )
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={clsx('ml-1 rounded border border-line-strong bg-panel px-1 py-px font-mono text-[10px] leading-none text-subtle', className)}>
      {children}
    </kbd>
  )
}

export function Card({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={clsx('card-sheen rounded-xl border border-line bg-panel', className)}>
      {children}
    </div>
  )
}

export function CardHeader({
  title,
  icon: Icon,
  subtitle,
  actions,
  className,
}: {
  title: ReactNode
  icon?: LucideIcon
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <div className={clsx('flex min-h-12 items-center gap-3 border-b border-line px-4 py-2.5', className)}>
      {Icon && <Icon className="size-4 shrink-0 text-subtle" />}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-semibold tracking-tight text-fg">{title}</div>
        {subtitle && <div className="truncate text-xs text-subtle">{subtitle}</div>}
      </div>
      {actions && <div className="flex items-center gap-1.5">{actions}</div>}
    </div>
  )
}

type Tone = 'neutral' | 'accent' | 'ok' | 'warn' | 'bad' | 'electric'

const toneClass: Record<Tone, string> = {
  neutral: 'border-line-strong bg-panel-2 text-muted',
  accent: 'border-accent/25 bg-accent-soft text-accent-fg',
  ok: 'border-ok/25 bg-ok/10 text-ok',
  warn: 'border-warn/25 bg-warn/10 text-warn',
  bad: 'border-bad/25 bg-bad/10 text-bad',
  electric: 'border-electric/25 bg-electric/10 text-electric',
}

export function Badge({ tone = 'neutral', children, className, icon: Icon }: { tone?: Tone; children: ReactNode; className?: string; icon?: LucideIcon }) {
  return (
    <span className={clsx('inline-flex h-5 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium whitespace-nowrap', toneClass[tone], className)}>
      {Icon && <Icon className="size-3" />}
      {children}
    </span>
  )
}

export function StatusDot({ state }: { state: 'ok' | 'warn' | 'bad' | 'idle' }) {
  return (
    <span
      className={clsx(
        'inline-block size-1.5 shrink-0 rounded-full',
        state === 'ok' && 'animate-pulse-ring bg-ok text-ok',
        state === 'warn' && 'bg-warn',
        state === 'bad' && 'bg-bad',
        state === 'idle' && 'bg-subtle',
      )}
    />
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('skeleton rounded-md', className)} />
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  className,
}: {
  icon: LucideIcon
  title: string
  body?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={clsx('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      <div className="mb-3 grid size-10 place-items-center rounded-xl border border-line-strong bg-panel-2 text-subtle">
        <Icon className="size-4.5" />
      </div>
      <div className="text-sm font-medium text-fg">{title}</div>
      {body && <div className="mt-1 max-w-sm text-xs leading-relaxed text-muted">{body}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode; icon?: LucideIcon; disabled?: boolean; title?: string }[]
  size?: Size
}) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-panel-2 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={clsx(
            'focus-ring inline-flex items-center gap-1.5 rounded-md font-medium transition-all disabled:cursor-not-allowed disabled:opacity-40',
            size === 'sm' ? 'h-6 px-2 text-[11px]' : 'h-7 px-2.5 text-xs',
            value === o.value ? 'bg-elevated text-fg shadow-sm ring-1 ring-line-strong' : 'text-muted hover:text-fg',
          )}
        >
          {o.icon && <o.icon className="size-3.5" />}
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight text-fg">{title}</h1>
        {description && <p className="mt-1 text-[13px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={clsx('animate-spin', className ?? 'size-4 text-subtle')} />
}
