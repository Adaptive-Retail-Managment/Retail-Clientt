import { forwardRef, useId, type ReactNode, type SelectHTMLAttributes } from 'react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  hint?: string;
  error?: string;
  options?: SelectOption[];
  placeholder?: string;
  optionalLabel?: string;
  children?: ReactNode;
  /** Optional adornment rendered inside the field label (e.g. help trigger). */
  labelAdornment?: ReactNode;
}

export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(function SelectField(
  {
    label,
    hint,
    error,
    options,
    placeholder,
    optionalLabel,
    labelAdornment,
    id,
    className,
    required,
    children,
    ...rest
  },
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
        {labelAdornment}
      </label>
      <div className="field__control">
        <select
          ref={ref}
          id={fieldId}
          className="field__input field__select"
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          {...rest}
        >
          {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
          {options
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                  {opt.label}
                </option>
              ))
            : children}
        </select>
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
