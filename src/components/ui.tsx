import { useEffect, useRef, useState, type ReactNode } from 'react'

export function Field(props: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <label className="label">{props.label}</label>
      {props.children}
      {props.hint && <p className="mt-1 text-xs text-zinc-600">{props.hint}</p>}
    </div>
  )
}

export function TextInput(props: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  mono?: boolean
}) {
  return (
    <input
      type="text"
      className={`input ${props.mono ? 'font-mono text-xs' : ''}`}
      value={props.value}
      placeholder={props.placeholder}
      onChange={(e) => props.onChange(e.target.value)}
    />
  )
}

export function NumberInput(props: {
  value: number
  onChange: (v: number) => void
  className?: string
}) {
  return (
    <input
      type="number"
      className={`input ${props.className ?? ''}`}
      value={Number.isFinite(props.value) ? props.value : 0}
      onChange={(e) => props.onChange(Number(e.target.value))}
    />
  )
}

export function TextArea(props: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  rows?: number
  serif?: boolean
}) {
  return (
    <textarea
      className={`input ${props.serif ? 'font-serif text-[15px]' : ''}`}
      value={props.value}
      placeholder={props.placeholder}
      rows={props.rows ?? 4}
      onChange={(e) => props.onChange(e.target.value)}
    />
  )
}

export function Select(props: {
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  placeholder?: string
}) {
  return (
    <select className="input" value={props.value} onChange={(e) => props.onChange(e.target.value)}>
      {props.placeholder && <option value="">{props.placeholder}</option>}
      {props.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function TagEditor(props: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [draft, setDraft] = useState('')
  const commit = () => {
    const t = draft.trim()
    if (t && !props.tags.includes(t)) props.onChange([...props.tags, t])
    setDraft('')
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {props.tags.map((tag) => (
        <span key={tag} className="tag-chip">
          {tag}
          <button
            className="cursor-pointer text-zinc-600 hover:text-zinc-300"
            onClick={() => props.onChange(props.tags.filter((t) => t !== tag))}
          >
            ×
          </button>
        </span>
      ))}
      <input
        type="text"
        className="min-w-24 flex-1 border-none bg-transparent px-1 py-0.5 text-xs text-zinc-300 placeholder:text-zinc-700 focus:outline-none"
        value={draft}
        placeholder="add tag…"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault()
            commit()
          }
        }}
        onBlur={commit}
      />
    </div>
  )
}

/** Small inline popover: click the trigger to open a floating panel. Used in
 *  Writer View so metadata never permanently crowds the prose. */
export function Popover(props: {
  trigger: (open: boolean) => ReactNode
  children: ReactNode
  width?: string
  align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  return (
    <span className="relative inline-block">
      <span onClick={() => setOpen(!open)}>{props.trigger(open)}</span>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            className={`absolute z-50 mt-1 ${props.align === 'right' ? 'right-0' : 'left-0'} ${
              props.width ?? 'w-[26rem]'
            } max-h-96 overflow-y-auto rounded border border-zinc-700 bg-zinc-950 p-3 shadow-2xl`}
          >
            {props.children}
          </div>
        </>
      )}
    </span>
  )
}

export function Modal(props: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-[10vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) props.onClose()
      }}
    >
      <div
        ref={ref}
        className={`flex max-h-[75vh] w-full ${props.wide ? 'max-w-3xl' : 'max-w-xl'} flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 shadow-2xl`}
      >
        <div className="flex items-center justify-between border-b border-zinc-900 px-4 py-3">
          <h2 className="section-title">{props.title}</h2>
          <button className="btn btn-ghost px-1.5 py-0.5" onClick={props.onClose}>
            ✕
          </button>
        </div>
        <div className="overflow-y-auto p-4">{props.children}</div>
      </div>
    </div>
  )
}

/** Master–detail list layout used by Characters / Voices / Evidence / State. */
export function ListDetail(props: {
  items: { id: string; title: string; subtitle?: string }[]
  selectedId: string | null
  onSelect: (id: string) => void
  onAdd: () => void
  addLabel: string
  children: ReactNode
}) {
  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-64 shrink-0 flex-col border-r border-zinc-900">
        <div className="border-b border-zinc-900 p-2">
          <button className="btn w-full justify-center" onClick={props.onAdd}>
            + {props.addLabel}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {props.items.map((item) => (
            <button
              key={item.id}
              onClick={() => props.onSelect(item.id)}
              className={`block w-full cursor-pointer border-b border-zinc-900/60 px-3 py-2.5 text-left hover:bg-zinc-900 ${
                item.id === props.selectedId ? 'bg-zinc-900' : ''
              }`}
            >
              <div className="truncate text-sm text-zinc-200">{item.title || 'Untitled'}</div>
              {item.subtitle && <div className="truncate text-xs text-zinc-600">{item.subtitle}</div>}
            </button>
          ))}
          {props.items.length === 0 && (
            <p className="p-4 text-sm text-zinc-600">Nothing here yet.</p>
          )}
        </div>
      </div>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">{props.children}</div>
    </div>
  )
}

export function ConfirmDelete(props: {
  title: string
  message: string
  references: string[]
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <Modal title={props.title} onClose={props.onCancel}>
      <p className="text-sm text-zinc-300">{props.message}</p>
      {props.references.length > 0 && (
        <div className="mt-3 max-h-48 overflow-y-auto rounded border border-amber-900/50 bg-amber-950/20 p-3">
          <p className="mb-2 text-xs font-medium text-amber-500">
            Referenced in {props.references.length} place{props.references.length === 1 ? '' : 's'} —
            deleting will break these:
          </p>
          <ul className="space-y-1 text-xs text-amber-200/70">
            {props.references.map((r, i) => (
              <li key={i}>• {r}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn" onClick={props.onCancel}>
          Cancel
        </button>
        <button className="btn btn-danger" onClick={props.onConfirm}>
          {props.references.length > 0 ? 'Delete anyway' : 'Delete'}
        </button>
      </div>
    </Modal>
  )
}
