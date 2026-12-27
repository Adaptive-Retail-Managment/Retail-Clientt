import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';

export interface SearchableSelectOption {
  value: string;
  label: string;
  /** Optional secondary text shown next to the label. */
  hint?: string;
}

export interface SearchableSelectGroup {
  label: string;
  options: SearchableSelectOption[];
}

interface SearchableSelectProps {
  id?: string;
  label?: string;
  value: string;
  /** Called with the selected option value ('' clears the selection). */
  onChange: (value: string) => void;
  /** Flat options, or grouped options (groups take precedence). */
  options?: SearchableSelectOption[];
  groups?: SearchableSelectGroup[];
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
  /** Optional adornment rendered inside the field label (e.g. help trigger). */
  labelAdornment?: ReactNode;
}

function flatten(groups?: SearchableSelectGroup[], options?: SearchableSelectOption[]) {
  if (groups?.length) return groups.flatMap((g) => g.options);
  return options ?? [];
}

/**
 * Searchable dropdown (combobox) for controlled selections. Long lists are
 * filtered as the user types; `allowCustom` surfaces an explicit custom-value
 * row so free-text entry stays possible without a separate input.
 */
export function SearchableSelect({
  id,
  label,
  value,
  onChange,
  options,
  groups,
  placeholder,
  disabled,
  error,
  hint,
  required,
  allowCustom,
  customLabel,
  emptyText,
  'aria-label': ariaLabel,
  labelAdornment,
}: SearchableSelectProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const listId = `${inputId}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);

  const all = useMemo(() => flatten(groups, options), [groups, options]);
  const selected = all.find((o) => o.value === value);

  const filteredGroups = useMemo(() => {
    // Accent/punctuation-insensitive matching so "loreal" finds "L'Oréal".
    const norm = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '');
    const q = norm(query);
    const match = (o: SearchableSelectOption) =>
      !q ||
      norm(o.label).includes(q) ||
      norm(o.value).includes(q) ||
      norm(o.hint ?? '').includes(q);
    if (groups?.length) {
      return groups
        .map((g) => ({ ...g, options: g.options.filter(match) }))
        .filter((g) => g.options.length > 0);
    }
    const opts = all.filter(match);
    return opts.length ? [{ label: '', options: opts }] : [];
  }, [groups, all, query]);

  const flatFiltered = useMemo(() => filteredGroups.flatMap((g) => g.options), [filteredGroups]);

  const customQuery = query.trim();
  const showCustom =
    allowCustom &&
    customQuery.length > 0 &&
    !all.some((o) => o.value.toLowerCase() === customQuery.toLowerCase());

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const pick = (v: string) => {
    setQuery('');
    setOpen(false);
    setActiveIndex(-1);
    onChange(v);
  };

  const pickCustom = () => {
    const v = customQuery;
    setQuery('');
    setOpen(false);
    setActiveIndex(-1);
    onChange(v);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActiveIndex((i) => Math.min(i + 1, flatFiltered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, -1));
    } else if (e.key === 'Enter') {
      if (open && activeIndex >= 0 && flatFiltered[activeIndex]) {
        e.preventDefault();
        pick(flatFiltered[activeIndex]!.value);
      } else if (open && showCustom) {
        e.preventDefault();
        pickCustom();
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
    }
  };

  const display = open
    ? query
    : selected
      ? `${selected.label}${selected.hint ? ` — ${selected.hint}` : ''}`
      : value;

  return (
    <div className={`ss-select${error ? ' ss-select--error' : ''}`} ref={rootRef}>
      {label ? (
        <label
          className={`field__label${required ? ' field__label--required' : ''}`}
          htmlFor={inputId}
        >
          <span>{label}</span>
          {labelAdornment}
        </label>
      ) : null}
      <div className="ss-select__control">
        <input
          id={inputId}
          className="field__input"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={ariaLabel ?? label}
          aria-autocomplete="list"
          aria-required={required}
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={placeholder}
          value={display}
          onFocus={() => {
            setQuery('');
            setOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onKeyDown={onKeyDown}
        />
        <span className="ss-select__chevron" aria-hidden="true">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </div>
      {open ? (
        <ul className="ss-select__list" id={listId} role="listbox">
          {filteredGroups.map((g, gi) => (
            <li key={g.label || `g-${gi}`} role="presentation">
              {g.label ? <div className="ss-select__group">{g.label}</div> : null}
              <ul role="presentation">
                {g.options.map((opt) => {
                  const idx = flatFiltered.indexOf(opt);
                  return (
                    <li key={opt.value} role="option" aria-selected={opt.value === value}>
                      <button
                        type="button"
                        className={`ss-select__option${idx === activeIndex ? ' ss-select__option--active' : ''}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => pick(opt.value)}
                      >
                        <span>{opt.label}</span>
                        {opt.hint ? <span className="ss-select__hint">{opt.hint}</span> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
          {flatFiltered.length === 0 && !showCustom ? (
            <li className="ss-select__empty">{emptyText ?? '—'}</li>
          ) : null}
          {showCustom ? (
            <li role="option" aria-selected={false}>
              <button
                type="button"
                className="ss-select__option ss-select__option--custom"
                onClick={pickCustom}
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
