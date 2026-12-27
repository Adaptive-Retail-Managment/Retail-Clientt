import type { FormHTMLAttributes, ReactNode } from 'react';

export interface FormSectionProps {
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
}

/** Semantic grouped section inside a form for logical organization. */
export function FormSection({ title, description, children, className }: FormSectionProps) {
  return (
    <fieldset className={`form-section${className ? ` ${className}` : ''}`}>
      {title ? <legend className="form-section__title">{title}</legend> : null}
      {description ? <p className="form-section__description">{description}</p> : null}
      <div className="form-section__content">{children}</div>
    </fieldset>
  );
}

export interface FormGridProps {
  columns?: 1 | 2 | 3;
  children: ReactNode;
  className?: string;
}

/** Responsive multi-column grid that collapses cleanly on narrow viewports. */
export function FormGrid({ columns = 2, children, className }: FormGridProps) {
  return (
    <div className={`form-grid form-grid--${columns}${className ? ` ${className}` : ''}`}>
      {children}
    </div>
  );
}

export interface FormActionsProps {
  children: ReactNode;
  align?: 'start' | 'end' | 'between';
  className?: string;
}

/** Consistent action row for submit / cancel controls. */
export function FormActions({ children, align = 'end', className }: FormActionsProps) {
  return (
    <div className={`form-actions form-actions--${align}${className ? ` ${className}` : ''}`}>
      {children}
    </div>
  );
}

export interface FormProps extends FormHTMLAttributes<HTMLFormElement> {
  children: ReactNode;
}

/** Base form wrapper with consistent vertical rhythm. */
export function Form({ children, className, ...rest }: FormProps) {
  return (
    <form className={`ui-form${className ? ` ${className}` : ''}`} {...rest}>
      {children}
    </form>
  );
}
