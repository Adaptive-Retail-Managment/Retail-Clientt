import { forwardRef, useId, type TextareaHTMLAttributes } from 'react';

export interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
  error?: string;
  optionalLabel?: string;
}

export const TextAreaField = forwardRef<HTMLTextAreaElement, TextAreaFieldProps>(
  function TextAreaField(
    { label, hint, error, optionalLabel, id, className, required, rows = 3, ...rest },
    ref,
  ) {
    const autoId = useId();
    const fieldId = id ?? autoId;
    const describedBy = [
      hint && !error ? `${fieldId}-hint` : null,
      error ? `${fieldId}-error` : null,
    ]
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
        <textarea
          ref={ref}
          id={fieldId}
          rows={rows}
          className="field__input field__textarea"
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          {...rest}
        />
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
  },
);
