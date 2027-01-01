import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from '../../lib/i18n/i18n';

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | 'workspace';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: DialogSize;
  children: ReactNode;
  footer?: ReactNode;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let openDialogCount = 0;
let prevBodyOverflow = '';
/** Stack of open dialogs — only the topmost one responds to Escape/Tab. */
const dialogStack: symbol[] = [];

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
}: DialogProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const descId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  // Keep the latest onClose without re-triggering the open/focus effect.
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (openDialogCount === 0) {
      prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openDialogCount += 1;
    const dialogId = Symbol('dialog');
    dialogStack.push(dialogId);

    const onKey = (e: KeyboardEvent) => {
      // Nested dialogs (e.g. a row editor inside an import wizard) must not
      // steal keys from the topmost surface.
      if (dialogStack[dialogStack.length - 1] !== dialogId) return;
      if (e.key === 'Escape') {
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
      const idx = dialogStack.indexOf(dialogId);
      if (idx >= 0) dialogStack.splice(idx, 1);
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

  return (
    <div
      className={`dialog-backdrop${size === 'workspace' ? ' dialog-backdrop--workspace' : ''}`}
      onClick={() => onCloseRef.current()}
    >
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
            onClick={() => onCloseRef.current()}
            aria-label={t('ui.dialog.close')}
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
