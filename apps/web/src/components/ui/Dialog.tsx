import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from '../../lib/i18n/i18n';

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: DialogSize;
  children: ReactNode;
  footer?: ReactNode;
  /** If true, prevents closing via escape key or backdrop click during submission */
  preventClose?: boolean;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let openDialogCount = 0;
let prevBodyOverflow = '';

/**
 * Accessible modal dialog:
 * - Stores `onClose` in a ref so parent re-renders (e.g. typing in a form
 *   input inside the dialog) NEVER re-run the focus effect or steal focus.
 * - Focuses `[data-autofocus]` or the first focusable element inside the body,
 *   instead of jumping straight to the close button.
 * - Traps Tab focus inside the dialog and restores focus on close.
 * - Locks body scroll while open and supports responsive viewport sizing.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  size = 'md',
  children,
  footer,
  preventClose = false,
}: DialogProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const descId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const preventCloseRef = useRef(preventClose);

  // Keep the latest onClose without re-triggering the open/focus effect.
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    preventCloseRef.current = preventClose;
  }, [preventClose]);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (openDialogCount === 0) {
      prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openDialogCount += 1;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !preventCloseRef.current) {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && ref.current) {
        const focusables = Array.from(
          ref.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusables.length === 0) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKey);

    // Focus [data-autofocus], then the first interactive control inside body,
    // falling back to footer/dialog itself — never stealing focus to "×".
    const container = ref.current;
    const target =
      container?.querySelector<HTMLElement>('[data-autofocus]') ??
      bodyRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ??
      container?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    if (target && !container?.contains(document.activeElement)) {
      target.focus();
    }

    return () => {
      document.removeEventListener('keydown', onKey);
      openDialogCount = Math.max(0, openDialogCount - 1);
      if (openDialogCount === 0) {
        document.body.style.overflow = prevBodyOverflow;
      }
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  const handleBackdropClick = () => {
    if (!preventCloseRef.current) {
      onCloseRef.current();
    }
  };

  return (
    <div className="dialog-backdrop" onClick={handleBackdropClick}>
      <div
        ref={ref}
        className={`dialog dialog--${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="dialog__header">
          <div className="dialog__heading">
            <h2 id={titleId}>{title}</h2>
            {description ? (
              <p id={descId} className="dialog__description">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="dialog__close"
            onClick={() => !preventCloseRef.current && onCloseRef.current()}
            aria-label={t('ui.dialog.close')}
            disabled={preventClose}
          >
            ×
          </button>
        </header>
        <div ref={bodyRef} className="dialog__body">
          {children}
        </div>
        {footer ? <footer className="dialog__footer">{footer}</footer> : null}
      </div>
    </div>
  );
}
