/**
 * ValidatedTextField - A TextField component with integrated validation.
 *
 * This component wraps the base TextField to provide consistent validation
 * behavior across all forms. It handles:
 * - Error display
 * - Required field indicators
 * - Validation on blur (configurable)
 * - Accessibility attributes
 */

import { forwardRef, useId } from 'react';
import { TextField, type TextFieldProps } from './TextField';
import { useTranslation } from '../../lib/i18n/i18n';

export interface ValidatedTextFieldProps extends Omit<TextFieldProps, 'error'> {
  /** Validation error message (i18n key or string) */
  error?: string | null;
  /** Whether the field has been touched/interacted with */
  touched?: boolean;
  /** Callback when field is blurred */
  onBlur?: (event: React.FocusEvent<HTMLInputElement>) => void;
}

export const ValidatedTextField = forwardRef<HTMLInputElement, ValidatedTextFieldProps>(
  function ValidatedTextField({ error, touched, onBlur, hint, ...rest }, ref) {
    const { t } = useTranslation();
    const autoId = useId();
    const fieldId = rest.id ?? autoId;

    // Only show error if field has been touched or if it's a server error
    const shouldShowError = touched || error;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const errorMessage =
      shouldShowError && error
        ? error.startsWith('validation.')
          ? t(error as any)
          : error
        : undefined;

    // Hide hint when error is shown
    const shouldShowHint = hint && !errorMessage;

    const handleBlur = (event: React.FocusEvent<HTMLInputElement>) => {
      onBlur?.(event);
    };

    return (
      <TextField
        {...rest}
        ref={ref}
        id={fieldId}
        error={errorMessage}
        hint={shouldShowHint ? hint : undefined}
        onBlur={handleBlur}
      />
    );
  },
);
