import {
  forwardRef,
  useId,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';

const SKIP_CAPITALIZE_NAME =
  /(email|password|sku|barcode|code|slug|token|url|phone|tel|username|reference|receipt|batch|lot)/i;

function shouldAutoCapitalize(
  type: InputHTMLAttributes<HTMLInputElement>['type'],
  name: string | undefined,
  autoCapitalize: string | undefined,
): boolean {
  if (autoCapitalize === 'none' || autoCapitalize === 'off' || autoCapitalize === 'characters') {
    return false;
  }
  if (type && type !== 'text') return false;
  if (name && SKIP_CAPITALIZE_NAME.test(name)) return false;
  return true;
}

function capitalizeWords(value: string): string {
  return value.replace(
    /(^|[\s-])(\p{L})/gu,
    (_, sep: string, ch: string) => sep + ch.toUpperCase(),
  );
}

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
  icon?: ReactNode;
  endAdornment?: ReactNode;
  optionalLabel?: string;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  {
    label,
    hint,
    error,
    icon,
    endAdornment,
    optionalLabel,
    id,
    className,
    required,
    type,
    name,
    autoCapitalize,
    onChange,
    ...rest
  },
  ref,
) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const capitalize = shouldAutoCapitalize(type, name, autoCapitalize);
  const describedBy = [hint && !error ? `${fieldId}-hint` : null, error ? `${fieldId}-error` : null]
    .filter(Boolean)
    .join(' ');

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (capitalize) {
      const target = event.target;
      const next = capitalizeWords(target.value);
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
          type={type}
          name={name}
          autoCapitalize={autoCapitalize ?? (capitalize ? 'words' : undefined)}
          className="field__input"
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          onChange={handleChange}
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
