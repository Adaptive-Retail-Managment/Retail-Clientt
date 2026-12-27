import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { SearchableSelectOption } from './SearchableSelect';

interface SearchableMultiSelectProps {
  id?: string;
  label?: string;
  /** Currently selected option values. */
  values: string[];
  /** Called with the full next selection. */
  onChange: (values: string[]) => void;
  options?: SearchableSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  error?: string;
  hint?: string;
  required?: boolean;
  /** When true, a non-matching query offers a custom-value row. */
  allowCustom?: boolean;
  /** Label for the custom-value row; receives the typed query. */
  customLabel?: (query: string) => string;
  emptyText?: string;
  'aria-label'?: string;
}

/**
 * Searchable multi-select (combobox) for controlled multi-value selections.
 * Selected values render as removable chips; the dropdown toggles options
 * without closing, and `allowCustom` surfaces an explicit custom-value row.
 * Mirrors SearchableSelect's filtering and keyboard behavior.
 */
export function SearchableMultiSelect({
  id,
  label,
  values,
  onChange,
  options,
  placeholder,
  disabled,
  error,
  hint,
  required,
  allowCustom,
  customLabel,
  emptyText,
  'aria-label': ariaLabel,
}: SearchableMultiSelectProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const listId = `${inputId}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);

  const all = useMemo(() => options ?? [], [options]);
  const labelFor = (v: string) => all.find((o) => o.value === v)?.label ?? v;

  const filtered = useMemo(() => {
    // Accent/punctuation-insensitive matching, same as SearchableSelect.
    const norm = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '');
    const q = norm(query);
    if (!q) return all;
    return all.filter(
      (o) =>
        norm(o.label).includes(q) || norm(o.value).includes(q) || norm(o.hint ?? '').includes(q),
    );
  }, [all, query]);

  const customQuery = query.trim().replace(/,/g, ' ').trim();
  const showCustom =
    allowCustom &&
    customQuery.length > 0 &&
    !all.some((o) => o.value.toLowerCase() === customQuery.toLowerCase()) &&
    !values.some((v) => v.toLowerCase() === customQuery.toLowerCase());

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const toggle = (v: string) => {
    onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
    setQuery('');
    setActiveIndex(-1);
  };

  const addCustom = () => {
    const v = customQuery;
    if (!v) return;
    setQuery('');
    setActiveIndex(-1);
    if (!values.some((x) => x.toLowerCase() === v.toLowerCase())) {
      onChange([...values, v]);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, -1));
    } else if (e.key === 'Enter') {
      if (open && activeIndex >= 0 && filtered[activeIndex]) {
        e.preventDefault();
        toggle(filtered[activeIndex]!.value);
      } else if (open && showCustom) {
        e.preventDefault();
        addCustom();
      } else if (open && query.trim() === '' && values.length > 0) {
        // Enter with no query and nothing highlighted clears the last chip.
        e.preventDefault();
        onChange(values.slice(0, -1));
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
    } else if (e.key === 'Backspace' && query === '' && values.length > 0) {
      onChange(values.slice(0, -1));
    }
  };

  return (
    <div className={`ss-select${error ? ' ss-select--error' : ''}`} ref={rootRef}>
      {label ? (
        <label
          className={`field__label${required ? ' field__label--required' : ''}`}
          htmlFor={inputId}
        >
          <span>{label}</span>
        </label>
      ) : null}
      <div
        className={`field__input sms-select${disabled ? ' sms-select--disabled' : ''}`}
        onClick={() => {
          if (!disabled) {
            setOpen(true);
            rootRef.current?.querySelector('input')?.focus();
          }
        }}
      >
        {values.map((v) => (
          <span key={v} className="sms-chip">
            {labelFor(v)}
            <button
              type="button"
              className="sms-chip__remove"
              aria-label={`Remove ${labelFor(v)}`}
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                toggle(v);
              }}
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={inputId}
          className="sms-select__input"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={ariaLabel ?? label}
          aria-autocomplete="list"
          aria-required={required}
          aria-invalid={!!error}
          autoComplete="off"
          disabled={disabled}
          placeholder={values.length === 0 ? placeholder : undefined}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      {open ? (
        <ul className="ss-select__list" id={listId} role="listbox" aria-multiselectable="true">
          {filtered.map((opt) => {
            const idx = filtered.indexOf(opt);
            const selected = values.includes(opt.value);
            return (
              <li key={opt.value} role="option" aria-selected={selected}>
                <button
                  type="button"
                  className={`ss-select__option${idx === activeIndex ? ' ss-select__option--active' : ''}${selected ? ' sms-option--selected' : ''}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => toggle(opt.value)}
                >
                  <span>
                    {selected ? '✓ ' : ''}
                    {opt.label}
                  </span>
                  {opt.hint ? <span className="ss-select__hint">{opt.hint}</span> : null}
                </button>
              </li>
            );
          })}
          {filtered.length === 0 && !showCustom ? (
            <li className="ss-select__empty">{emptyText ?? '—'}</li>
          ) : null}
          {showCustom ? (
            <li role="option" aria-selected={false}>
              <button
                type="button"
                className="ss-select__option ss-select__option--custom"
                onClick={addCustom}
              >
                {customLabel ? customLabel(customQuery) : customQuery}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
      {hint && !error ? <p className="field__hint">{hint}</p> : null}
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
