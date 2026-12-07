import { useId, useState, type ReactNode, type SelectHTMLAttributes } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface ControlProps { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string; 'aria-required'?: boolean }

/** Rótulo + controle + mensagem de erro associada (aria-describedby / aria-invalid). */
export function Field({ label, error, hint, required, className, hideLabel, children }: {
  label: string; error?: string; hint?: string; required?: boolean; className?: string; hideLabel?: boolean; children: (p: ControlProps) => ReactNode
}) {
  const id = useId()
  const descId = error ? `${id}-err` : hint ? `${id}-hint` : undefined
  return (
    <div className={className}>
      <label htmlFor={id} className={cn('mb-2 block text-sm', hideLabel && 'sr-only')}>{label}{required && <span aria-hidden className="text-danger ml-0.5">*</span>}</label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': descId, 'aria-required': required || undefined })}
      {error ? <p id={`${id}-err`} className="text-danger mt-1.5 text-xs">{error}</p> : hint ? <p id={`${id}-hint`} className="text-muted mt-1.5 text-xs">{hint}</p> : null}
    </div>
  )
}

const inputCls = 'bg-bg border-line focus:border-accent aria-[invalid=true]:border-danger h-12 w-full rounded-md border px-4 text-sm placeholder:text-muted/70'

export interface TextFieldProps {
  name?: string; label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; required?: boolean
  type?: 'text' | 'email' | 'password'; placeholder?: string; autoComplete?: string; className?: string; hideLabel?: boolean
}

export function TextField({ label, name, value, onChange, type = 'text', placeholder, autoComplete, ...rest }: TextFieldProps) {
  const [shown, setShown] = useState(false)
  const isPwd = type === 'password'
  return (
    <Field label={label} error={rest.error} hint={rest.hint} required={rest.required} className={rest.className} hideLabel={rest.hideLabel}>
      {(a) => (
        <div className="relative">
          <input {...a} name={name ?? a.id} type={isPwd && shown ? 'text' : type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} className={cn(inputCls, isPwd && 'pr-11')} />
          {isPwd && (
            <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`} aria-pressed={shown} className="text-accent absolute right-3 top-1/2 -translate-y-1/2">
              {shown ? <Eye size={16} aria-hidden /> : <EyeOff size={16} aria-hidden />}
            </button>
          )}
        </div>
      )}
    </Field>
  )
}

export function SelectField({ label, name, value, onChange, options, placeholder, error, required, className, ...p }: Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value' | 'name'> & {
  name?: string;
  label: string; value: string; onChange: (v: string) => void; options: readonly string[]; placeholder?: string; error?: string; required?: boolean
}) {
  return (
    <Field label={label} error={error} required={required} className={className}>
      {(a) => (
        <select {...p} {...a} name={name ?? a.id} value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputCls, 'appearance-none', !value && 'text-muted')}>
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      )}
    </Field>
  )
}
