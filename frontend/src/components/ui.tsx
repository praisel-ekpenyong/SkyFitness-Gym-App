
import { Fragment, useRef, useState, useEffect, useCallback, forwardRef } from 'react'
import type { CSSProperties, ComponentProps, ComponentPropsWithoutRef, KeyboardEvent, ReactNode } from 'react'
import Icon from './Icon.tsx'
import type { IconName } from './Icon.tsx'
import { t } from '../lib/i18n.ts'
import { sliderPercent, sliderSteppedValue, sliderValueAtX } from '../lib/slider.ts'
import { useUI } from '../store/useUI.ts'


export const dotted = (items: readonly ReactNode[]) => items.filter(Boolean).map((x, i) => <Fragment key={i}>{i > 0 && ' · '}{x}</Fragment>)


interface NumberFieldBase extends Omit<ComponentProps<'input'>, 'value' | 'onChange'> {
  value: number | '' | undefined
  decimal?: boolean
}
interface RequiredNumberFieldProps extends NumberFieldBase {
  nullable?: false
  onChange: (n: number) => void
}
interface NullableNumberFieldProps extends NumberFieldBase {
  nullable: true
  onChange: (n: number | null) => void
}

export function NumberField({ value, onChange, onBlur, decimal = true, nullable, className = '', ...rest }: RequiredNumberFieldProps | NullableNumberFieldProps) {
  const [draft, setDraft] = useState<{ text: string, n: number | null } | null>(null)
  if (draft !== null && draft.n !== (value === '' ? null : value ?? null)) setDraft(null)
  const commit = (raw: string) => {
    let s = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '')
    const i = s.indexOf('.')
    if (i !== -1) s = decimal ? s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '') : s.slice(0, i)
    const typed = s === '' || s === '.' ? null : Math.max(0, parseFloat(s))
    setDraft({ text: s, n: nullable ? typed : typed ?? 0 })
    if (nullable) onChange(typed)
    else onChange(typed ?? 0)
  }
  return (
    <input
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
      className={'num ' + className}
      value={draft?.text ?? (value ?? '')}
      onFocus={e => e.target.select()}
      onChange={e => commit(e.target.value)}
      onBlur={e => { setDraft(null); onBlur?.(e) }}
      {...rest}
    />
  )
}

export const TextField = forwardRef<HTMLInputElement, ComponentPropsWithoutRef<'input'>>(function TextField({ className = '', ...rest }, ref) {
  return <input ref={ref} className={'field ' + className} {...rest} />
})

export function TextArea({ className = '', ...rest }: ComponentProps<'textarea'>) {
  return <textarea className={'field area ' + className} {...rest} />
}

interface SearchFieldProps extends ComponentProps<'input'> {
  value: string
  onClear?: () => void
}

export function SearchField({ value, onChange, onClear, className = '', style, 'aria-label': ariaLabel, ...rest }: SearchFieldProps) {
  const label = ariaLabel || rest.placeholder || t('Search')
  return (
    <div className={'search searchf ' + className} style={style}>
      <Icon name="magnifier" className="lead" />
      <input className="field input" value={value} onChange={onChange} aria-label={label} {...rest} />
      {!!value && (
        <button type="button" className="clear" onClick={onClear} aria-label={t('Clear')}>
          <Icon name="xmark" />
        </button>
      )}
    </div>
  )
}

interface SwitchProps extends Omit<ComponentProps<'button'>, 'onChange'> {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: string
}

export function Switch({ checked, onChange, disabled, label, 'aria-label': ariaLabel, ...rest }: SwitchProps) {
  const name = ariaLabel || label
  if (!name) throw new Error('Switch requires `label` or `aria-label` so it never renders as a bare switch.')
  return (
    <span className="sw-hit">
      <button
        type="button"
        role="switch"
        aria-checked={!!checked}
        aria-label={name}
        disabled={disabled}
        className={'sw' + (checked ? ' on' : '')}
        onClick={() => onChange(!checked)}
        {...rest}
      >
        <span className="knob" />
      </button>
    </span>
  )
}


interface SegmentedOption<Value> {
  value: Value
  label?: ReactNode
  sub?: ReactNode
  icon?: IconName
  ariaLabel?: string
}
interface SegmentedProps<Value> {
  options: readonly SegmentedOption<Value>[]
  value: Value
  onChange: (value: Value) => void
  className?: string
  label?: string
  'aria-label'?: string
  'aria-labelledby'?: string
}

export function Segmented<Value extends string | number>({ options, value, onChange, className = '', label, 'aria-label': ariaLabel, 'aria-labelledby': ariaLabelledby }: SegmentedProps<Value>) {
  const i = Math.max(0, options.findIndex(o => o.value === value))
  const name = ariaLabel || label
  const place: CSSProperties & Record<`--${string}`, number> = { '--n': options.length, '--i': i }
  const move = (currentTarget: HTMLElement, dir: number) => {
    const next = (i + dir + options.length) % options.length
    onChange(options[next].value)
    const radios = currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="radio"]')
    radios?.[next]?.focus()
  }
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowDown' && e.key !== 'ArrowLeft' && e.key !== 'ArrowUp') return
    e.preventDefault()
    move(e.currentTarget, (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1)
  }
  return (
    <div className={'seg ' + className} style={place}
      role="radiogroup" aria-label={name} aria-labelledby={ariaLabelledby}>
      <span className="seg-sel" aria-hidden="true" />
      {options.map((o, idx) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={idx === i ? 0 : -1}
          className={(o.value === value ? 'on' : '') + (o.sub ? ' has-sub' : '')}
          aria-label={o.ariaLabel}
          onClick={() => onChange(o.value)}
          onKeyDown={onKey}
        >
          {o.icon && <Icon name={o.icon} />}
          {o.label && <span>{o.label}</span>}
          {o.sub && <span className="seg-sub">{o.sub}</span>}
        </button>
      ))}
    </div>
  )
}

interface StepperProps {
  value: number | undefined
  step?: number
  onChange: (value: number) => void
  decimal?: boolean
  className?: string
  label?: string
  unit?: string
  'aria-label'?: string
}

export function Stepper({ value, step = 1, onChange, decimal = true, className = '', label, unit, 'aria-label': ariaLabel }: StepperProps) {
  const set = (v: number) => onChange(Math.max(0, Math.round((v || 0) * 100) / 100))
  const name = ariaLabel || label
  const decLabel = name ? t('Decrease {0}', name) : t('Decrease')
  const incLabel = name ? t('Increase {0}', name) : t('Increase')
  const inner = (
    <div className={'stp ' + className}>
      <button type="button" onClick={() => set((Number(value) || 0) - step)} aria-label={decLabel}><Icon name="minus" /></button>
      <span className="val">
        <NumberField value={value} decimal={decimal} onChange={onChange} aria-label={name} />
        {unit && <i>{unit}</i>}
      </span>
      <button type="button" onClick={() => set((Number(value) || 0) + step)} aria-label={incLabel}><Icon name="plus" /></button>
    </div>
  )
  if (!label) return inner
  return <div className="stp-w"><span className="stp-l">{label}</span>{inner}</div>
}


interface SliderProps extends Omit<ComponentProps<'div'>, 'onChange'> {
  value: number
  min?: number
  max?: number
  step?: number
  onChange: (value: number) => void
}

export function Slider({ value, min = 0, max = 100, step = 1, onChange, className = '', ...rest }: SliderProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState(false)
  const pct = sliderPercent(value, min, max)

  const posToValue = useCallback((clientX: number) => {
    const el = ref.current
    if (!el) return value
    const r = el.getBoundingClientRect()
    return sliderValueAtX(clientX, r.left, r.width, min, max, step)
  }, [min, max, step, value])

  useEffect(() => {
    if (!drag) return
    const move = (e: PointerEvent) => {
      e.preventDefault()
      onChange(posToValue(e.clientX))
    }
    const up = () => setDrag(false)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [drag, onChange, posToValue])

  const key = (e: KeyboardEvent<HTMLElement>) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step
      : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : 0
    if (!d) return
    e.preventDefault()
    onChange(sliderSteppedValue(value, d, min, max))
  }

  return (
    <div
      ref={ref}
      className={'sld' + (drag ? ' dragging' : '') + ' ' + className}
      role="slider"
      tabIndex={0}
      aria-label={rest['aria-label'] || t('Slider')}
      aria-valuenow={value} aria-valuemin={min} aria-valuemax={max}
      data-nodrag
      onKeyDown={key}
      onPointerDown={e => { e.currentTarget.setPointerCapture?.(e.pointerId); setDrag(true); onChange(posToValue(e.clientX)) }}
      {...rest}
    >
      <span className="sld-track"><span className="sld-fill" style={{ width: pct + '%' }} /></span>
      <span className="sld-knob" style={{ left: pct + '%' }} />
    </div>
  )
}

interface CheckProps extends Omit<ComponentProps<'button'>, 'onChange'> {
  checked: boolean | undefined
  onChange: (checked: boolean) => void
  size?: number | string
}

export function Check({ checked, onChange, className = '', size, children, 'aria-label': ariaLabel, ...rest }: CheckProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={!!checked}
      aria-label={ariaLabel || t('Complete set')}
      className={'chk' + (checked ? ' on' : '') + ' ' + className}
      style={size ? { width: size, height: size } : undefined}
      onClick={() => onChange(!checked)}
      {...rest}
    >
      <Icon name="check" />
      {children}
    </button>
  )
}


interface SectionProps {
  title?: ReactNode
  footer?: ReactNode
  children?: ReactNode
  className?: string
}

export function Section({ title, footer, children, className = '' }: SectionProps) {
  return (
    <section className={'sect ' + className}>
      {title && <h2 className="sect-t">{title}</h2>}
      <div className="sect-b">{children}</div>
      {footer && <p className="sect-f">{footer}</p>}
    </section>
  )
}

interface RowProps {
  icon?: IconName
  title: ReactNode
  subtitle?: ReactNode
  value?: ReactNode
  accessory?: 'none' | 'chevron' | 'check'
  onClick?: () => void
  danger?: boolean
  children?: ReactNode
  className?: string
}

export function Row({ icon, title, subtitle, value, accessory = 'none', onClick, danger, children, className = '' }: RowProps) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} className={'lrow' + (onClick ? ' tap' : '') + (danger ? ' danger' : '') + ' ' + className} onClick={onClick}>
      {icon && <span className="lrow-i"><Icon name={icon} /></span>}
      <span className="lrow-m">
        <span className="lrow-t">{title}</span>
        {subtitle && <span className="lrow-s">{subtitle}</span>}
      </span>
      {children}
      {value != null && <span className="lrow-v">{value}</span>}
      {accessory === 'chevron' && <Icon name="chevronRight" className="lrow-c" />}
      {accessory === 'check' && <Icon name="check" className="lrow-k" />}
    </Tag>
  )
}


interface SelectOption<Value> {
  value: Value
  label: ReactNode
  subtitle?: ReactNode
}
interface SelectRowProps<Value> {
  icon?: IconName
  title: ReactNode
  value: Value
  options: readonly SelectOption<Value>[]
  onChange: (value: Value) => void
  sheetTitle?: ReactNode
}

export function SelectRow<Value extends string | number>({ icon, title, value, options, onChange, sheetTitle }: SelectRowProps<Value>) {
  const cur = options.find(o => o.value === value)
  const open = () => {
    const { openSheet } = useUI.getState()
    const h = openSheet(close => (
      <>
        <h3>{sheetTitle || title}</h3>
        <div className="sect-b">
          {options.map(o => (
            <button key={o.value} className="lrow tap" onClick={() => { close(); onChange(o.value) }}>
              <span className="lrow-m"><span className="lrow-t">{o.label}</span>
                {o.subtitle && <span className="lrow-s">{o.subtitle}</span>}</span>
              {o.value === value && <Icon name="check" className="lrow-k" />}
            </button>
          ))}
        </div>
        <div className="gap8" />
      </>
    ))
    return h
  }
  return (
    <Row icon={icon} title={title} value={cur ? cur.label : value} accessory="chevron" onClick={open} />
  )
}


type ButtonVariant = 'plain' | 'tinted' | 'primary' | 'ghost' | 'danger'
type ButtonSize = 'sm' | 'xs'

interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: IconName
  trailingIcon?: IconName
}

export function Button({ variant = 'plain', size, icon, trailingIcon, children, className = '', ...rest }: ButtonProps) {
  return (
    <button type="button" className={`btn ${variant}${size ? ' ' + size : ''} ${className}`} {...rest}>
      {icon && <Icon name={icon} />}
      {children && <span>{children}</span>}
      {trailingIcon && <Icon name={trailingIcon} />}
    </button>
  )
}
