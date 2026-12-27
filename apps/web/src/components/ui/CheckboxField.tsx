import { forwardRef, useId, type InputHTMLAttributes } from 'react';

export interface CheckboxFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  description?: string;
  error?: string;
}

export const CheckboxField = forwardRef<HTMLInputElement, CheckboxFieldProps>(
  function CheckboxField({ label, description, error, id, className, ...rest }, ref) {
    const autoId = useId();
    const fieldId = id ?? autoId;
    const describedBy = [
      description && !error ? `${fieldId}-desc` : null,
      error ? `${fieldId}-error` : null,
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div className={`checkbox-field${className ? ` ${className}` : ''}`}>
        <label className="checkbox-field__control" htmlFor={fieldId}>
          <input
            ref={ref}
            id={fieldId}
            type="checkbox"
            className="checkbox-field__input"
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy || undefined}
            {...rest}
          />
          <span className="checkbox-field__body">
            <span className="checkbox-field__label">{label}</span>
            {description && !error ? (
              <span className="checkbox-field__desc" id={`${fieldId}-desc`}>
                {description}
              </span>
            ) : null}
          </span>
        </label>
        {error ? (
          <p className="field__error" id={`${fieldId}-error`} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  },
);
