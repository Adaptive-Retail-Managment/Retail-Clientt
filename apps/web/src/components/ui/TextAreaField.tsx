import { forwardRef, useId, type ChangeEvent, type TextareaHTMLAttributes } from 'react';

function capitalizeFirst(value: string): string {
  return value.replace(/^(\s*)(\p{L})/u, (_, ws: string, ch: string) => ws + ch.toUpperCase());
}

export interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
  error?: string;
  optionalLabel?: string;
}

export const TextAreaField = forwardRef<HTMLTextAreaElement, TextAreaFieldProps>(
  function TextAreaField(
    {
      label,
      hint,
      error,
      optionalLabel,
      id,
      className,
      required,
      rows = 3,
      autoCapitalize,
      onChange,
      ...rest
    },
    ref,
  ) {
    const autoId = useId();
    const fieldId = id ?? autoId;
    const capitalize = autoCapitalize !== 'none' && autoCapitalize !== 'off';
    const describedBy = [
      hint && !error ? `${fieldId}-hint` : null,
      error ? `${fieldId}-error` : null,
    ]
      .filter(Boolean)
      .join(' ');

    const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
      if (capitalize) {
        const target = event.target;
        const next = capitalizeFirst(target.value);
        if (next !== target.value) {
          const start = target.selectionStart;
          const end = target.selectionEnd;
          target.value = next;
          if (start !== null && end !== null) {
            target.setSelectionRange(start, end);
          }
        }
      }
      onChange?.(event);
    };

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
          autoCapitalize={autoCapitalize ?? 'sentences'}
          className="field__input field__textarea"
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          onChange={handleChange}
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
