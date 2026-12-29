/**
 * React hook for form validation using the shared validation utilities.
 *
 * Provides a simple API for managing form state, validation errors,
 * and submission handling with focus management.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import {
  type FieldErrors,
  validateForm,
  hasErrors,
  getFirstErrorField,
} from './validation';

export interface UseFormValidationOptions<T> {
  initialValues: T;
  validationSchema: {
    [K in keyof T]?: (value: T[K]) => string | undefined;
  };
  onSubmit: (values: T) => Promise<void> | void;
  validateOnBlur?: boolean;
  validateOnChange?: boolean;
}

export interface UseFormValidationReturn<T> {
  values: T;
  errors: FieldErrors<T>;
  touched: Partial<Record<keyof T, boolean>>;
  isSubmitting: boolean;
  isValid: boolean;
  isDirty: boolean;
  setFieldValue: <K extends keyof T>(field: K, value: T[K]) => void;
  setFieldTouched: <K extends keyof T>(field: K, touched: boolean) => void;
  validateField: <K extends keyof T>(field: K) => void;
  validateAll: () => boolean;
  handleSubmit: (event?: React.FormEvent) => Promise<void>;
  resetForm: () => void;
  focusFirstError: () => void;
}

/**
 * Hook for managing form validation.
 *
 * @example
 * ```tsx
 * const { values, errors, setFieldValue, handleSubmit } = useFormValidation({
 *   initialValues: { email: '', password: '' },
 *   validationSchema: {
 *     email: validateEmail,
 *     password: (v) => validatePassword(v, 8),
 *   },
 *   onSubmit: async (values) => {
 *     await apiLogin(values);
 *   },
 * });
 * ```
 */
export function useFormValidation<T extends Record<string, unknown>>({
  initialValues,
  validationSchema,
  onSubmit,
  validateOnBlur = true,
  validateOnChange = false,
}: UseFormValidationOptions<T>): UseFormValidationReturn<T> {
  const [values, setValues] = useState<T>(initialValues);
  const [errors, setErrors] = useState<FieldErrors<T>>({});
  const [touched, setTouched] = useState<Partial<Record<keyof T, boolean>>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  // Track initial values for dirty checking
  const initialValuesRef = useRef(initialValues);

  // Update initial values ref when initialValues change
  useEffect(() => {
    initialValuesRef.current = initialValues;
  }, [initialValues]);

  // Check if form is dirty
  useEffect(() => {
    const dirty = Object.keys(values).some(
      (key) => values[key as keyof T] !== initialValuesRef.current[key as keyof T],
    );
    setIsDirty(dirty);
  }, [values]);

  const isValid = !hasErrors(errors);

  const setFieldValue = useCallback(
    <K extends keyof T>(field: K, value: T[K]) => {
      setValues((prev: T) => ({ ...prev, [field]: value }));

      if (validateOnChange && touched[field]) {
        const validator = validationSchema[field];
        if (validator) {
          const error = validator(value);
          setErrors((prev: FieldErrors<T>) => ({ ...prev, [field]: error }));
        }
      }
    },
    [validateOnChange, touched, validationSchema],
  );

  const setFieldTouched = useCallback(
    <K extends keyof T>(field: K, fieldTouched: boolean) => {
      setTouched((prev: Partial<Record<keyof T, boolean>>) => ({ ...prev, [field]: fieldTouched }));

      if (validateOnBlur && fieldTouched) {
        const validator = validationSchema[field];
        if (validator) {
          const error = validator(values[field]);
          setErrors((prev: FieldErrors<T>) => ({ ...prev, [field]: error }));
        }
      }
    },
    [validateOnBlur, values, validationSchema],
  );

  const validateField = useCallback(
    <K extends keyof T>(field: K) => {
      const validator = validationSchema[field];
      if (validator) {
        const error = validator(values[field]);
        setErrors((prev) => ({ ...prev, [field]: error }));
        return error === undefined;
      }
      return true;
    },
    [values, validationSchema],
  );

  const validateAll = useCallback(() => {
    const newErrors = validateForm(values, validationSchema);
    setErrors(newErrors);
    setTouched(
      Object.keys(validationSchema).reduce(
        (acc: Partial<Record<keyof T, boolean>>, key) => ({ ...acc, [key]: true }),
        {} as Partial<Record<keyof T, boolean>>,
      ),
    );
    return !hasErrors(newErrors);
  }, [values, validationSchema]);

  const handleSubmit = useCallback(
    async (event?: React.FormEvent) => {
      event?.preventDefault();

      if (isSubmitting) return;

      const isValid = validateAll();
      if (!isValid) {
        return;
      }

      setIsSubmitting(true);
      try {
        await onSubmit(values);
      } catch (error) {
        // Error handling is left to the caller
        console.error('Form submission error:', error);
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, validateAll, onSubmit, values],
  );

  const resetForm = useCallback(() => {
    setValues(initialValues);
    setErrors({});
    setTouched({});
    setIsDirty(false);
  }, [initialValues]);

  const focusFirstError = useCallback(() => {
    const firstErrorField = getFirstErrorField(errors);
    if (firstErrorField) {
      const element = document.querySelector(`[name="${String(firstErrorField)}"]`) as HTMLElement;
      element?.focus();
    }
  }, [errors]);

  return {
    values,
    errors,
    touched,
    isSubmitting,
    isValid,
    isDirty,
    setFieldValue,
    setFieldTouched,
    validateField,
    validateAll,
    handleSubmit,
    resetForm,
    focusFirstError,
  };
}

/**
 * Simple hook for single-field validation (useful for controlled inputs).
 */
export function useFieldValidation<T>(
  value: T,
  validator: (value: T) => string | undefined,
  validateOnBlur = true,
) {
  const [error, setError] = useState<string | undefined>();
  const [touched, setTouched] = useState(false);

  const validate = useCallback(() => {
    const newError = validator(value);
    setError(newError);
    return newError === undefined;
  }, [value, validator]);

  const handleBlur = useCallback(() => {
    setTouched(true);
    if (validateOnBlur) {
      validate();
    }
  }, [validateOnBlur, validate]);

  const handleChange = useCallback(
    (newValue: T) => {
      setError(undefined);
      return newValue;
    },
    [],
  );

  return {
    error: touched ? error : undefined,
    touched,
    invalid: touched && error !== undefined,
    validate,
    handleBlur,
    handleChange,
  };
}
