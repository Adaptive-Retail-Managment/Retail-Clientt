import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
  icon?: ReactNode;
  endAdornment?: ReactNode;
  optionalLabel?: string;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hint, error, icon, endAdornment, optionalLabel, id, className, required, ...rest },
  ref,
) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const describedBy = [hint && !error ? `${fieldId}-hint` : null, error ? `${fieldId}-error` : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={`field${className ? ` ${className}` : ''}`}>
      <label
        className={`field__label${required ? ' field__label--required' : ''}`}
        htmlFor={fieldId}
      >
        <span>{label}</span>
        {!required && optionalLabel ? (
          <span className="field__optional">{optionalLabel}</span>
        ) : null}
      </label>
      <div
        className={`field__control${icon ? ' field__control--has-icon' : ''}${
          endAdornment ? ' field__control--has-end' : ''
        }`}
      >
        {icon ? (
          <span className="field__icon" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <input
          ref={ref}
          id={fieldId}
          className="field__input"
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          {...rest}
        />
        {endAdornment ? <span className="field__end">{endAdornment}</span> : null}
      </div>
      {hint && !error ? (
        <p className="field__hint" id={`${fieldId}-hint`}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="field__error" id={`${fieldId}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
});
