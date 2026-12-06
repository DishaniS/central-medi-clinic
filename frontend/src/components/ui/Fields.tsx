import { useId } from 'react'
import type { InputHTMLAttributes, SelectHTMLAttributes } from 'react'
import { Icon } from './Icon'

interface FieldProps {
  label: string
  error?: string
  hint?: string
}

export function Input({
  label,
  error,
  hint,
  id,
  required,
  ...props
}: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const generated = useId()
  const fieldId = id ?? generated
  const describedBy =
    [
      props['aria-describedby'],
      hint ? `${fieldId}-hint` : '',
      error ? `${fieldId}-error` : '',
    ]
      .filter(Boolean)
      .join(' ') || undefined
  return (
    <div className="form-field">
      <label htmlFor={fieldId}>
        {label}
        {required && <span className="required-marker"> (required)</span>}
      </label>
      {hint && (
        <p id={`${fieldId}-hint`} className="field-hint">
          {hint}
        </p>
      )}
      <input
        {...props}
        id={fieldId}
        required={required}
        className={`form-control ${props.className ?? ''}`}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
      />
      {error && <FieldError id={`${fieldId}-error`}>{error}</FieldError>}
    </div>
  )
}

export function Select({
  label,
  error,
  hint,
  id,
  required,
  children,
  ...props
}: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const generated = useId()
  const fieldId = id ?? generated
  const describedBy =
    [
      props['aria-describedby'],
      hint ? `${fieldId}-hint` : '',
      error ? `${fieldId}-error` : '',
    ]
      .filter(Boolean)
      .join(' ') || undefined
  return (
    <div className="form-field">
      <label htmlFor={fieldId}>
        {label}
        {required && <span className="required-marker"> (required)</span>}
      </label>
      {hint && (
        <p id={`${fieldId}-hint`} className="field-hint">
          {hint}
        </p>
      )}
      <div className="select-control">
        <select
          {...props}
          id={fieldId}
          required={required}
          className={`form-control ${props.className ?? ''}`}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
        >
          {children}
        </select>
        <Icon name="chevron" />
      </div>
      {error && <FieldError id={`${fieldId}-error`}>{error}</FieldError>}
    </div>
  )
}

export function FieldError({
  id,
  children,
}: {
  id: string
  children: React.ReactNode
}) {
  return (
    <p id={id} role="alert" className="field-error">
      {children}
    </p>
  )
}
