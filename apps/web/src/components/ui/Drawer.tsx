import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from '../../lib/i18n/i18n';

export type DrawerSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: DrawerSize;
  children: ReactNode;
  footer?: ReactNode;
  /** If true, prevents closing via escape key or backdrop click during submission */
  preventClose?: boolean;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let openDrawerCount = 0;
let prevBodyOverflow = '';

/**
 * Slide-over drawer panel for medium-to-large forms.
 * 
 * Features:
 * - Smooth slide-in animation from right
 * - Backdrop with click-to-close (when not preventing)
 * - Escape key handling (when not preventing)
 * - Focus trap inside drawer
 * - Restore focus on close
 * - Body scroll lock while open
 * - Responsive sizing
 * - Persistent footer with actions
 * 
 * @example
 * <Drawer open={isOpen} onClose={() => setIsOpen(false)} title="Add Employee" size="md">
 *   <EmployeeForm />
 *   <footer>
 *     <Button onClick={onCancel}>Cancel</Button>
 *     <Button onClick={onSave}>Save</Button>
 *   </footer>
 * </Drawer>
 */
export function Drawer({
  open,
  onClose,
  title,
  description,
  size = 'md',
  children,
  footer,
  preventClose = false,
}: DrawerProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const descId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const preventCloseRef = useRef(preventClose);

  // Keep latest callbacks without re-triggering effects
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

    if (openDrawerCount === 0) {
      prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openDrawerCount += 1;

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

    // Focus [data-autofocus], then the first interactive control inside body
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
      openDrawerCount = Math.max(0, openDrawerCount - 1);
      if (openDrawerCount === 0) {
        document.body.style.overflow = prevBodyOverflow;
      }
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  const handleBackdropClick = () => {
    if (!preventCloseRef.current) {
      onCloseRef.current();
    }
  };

  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={handleBackdropClick}>
      <div
        ref={ref}
        className={`drawer drawer--${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="drawer__header">
          <div className="drawer__heading">
            <h2 id={titleId}>{title}</h2>
            {description ? (
              <p id={descId} className="drawer__description">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="drawer__close"
            onClick={() => !preventCloseRef.current && onCloseRef.current()}
            aria-label={t('ui.dialog.close')}
            disabled={preventClose}
          >
            ×
          </button>
        </header>
        <div ref={bodyRef} className="drawer__body">
          {children}
        </div>
        {footer ? <footer className="drawer__footer">{footer}</footer> : null}
      </div>
    </div>
  );
}
