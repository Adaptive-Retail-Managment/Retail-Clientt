import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { HelpCircle, LogOut, Settings } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useSession } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useHelp } from '../../help/help-context';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.charAt(0).toUpperCase();
  return `${parts[0]!.charAt(0)}${parts[parts.length - 1]!.charAt(0)}`.toUpperCase();
}

/**
 * Compact circular user avatar button opening a single account dropdown with:
 * - Account header (avatar, display name, email / active role)
 * - Settings (/app/settings)
 * - Help Center (existing HelpProvider drawer)
 * - Divider
 * - Logout (existing session signOut flow)
 */
export function UserAvatarMenu() {
  const { t } = useTranslation();
  const { session, signOut } = useSession();
  const { workspace } = useWorkspace();
  const { openHelpCenter } = useHelp();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (!menuRef.current) return;
      const items = Array.from(
        menuRef.current.querySelectorAll<HTMLElement>('a, button:not([disabled])'),
      );
      if (items.length === 0) return;
      const idx = items.indexOf(document.activeElement as HTMLElement);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        items[(idx + 1) % items.length]?.focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        items[(idx - 1 + items.length) % items.length]?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (session.status !== 'authenticated') {
    return (
      <Link to="/login" className="app-topbar__user">
        {t('auth.signIn')}
      </Link>
    );
  }

  const displayName = session.user?.displayName?.trim() || t('shell.user');
  const email = session.user?.email;
  const membership = workspace.activeBusinessId
    ? session.memberships.find((m) => m.businessId === workspace.activeBusinessId)
    : session.memberships[0];
  const roleLabel = membership?.role
    ? membership.role.charAt(0).toUpperCase() + membership.role.slice(1)
    : null;
  const initials = getInitials(displayName);

  return (
    <div className="user-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="user-menu__trigger"
        aria-label={displayName}
        aria-haspopup="menu"
        aria-expanded={open}
        title={displayName}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="user-menu__avatar" aria-hidden="true">
          {initials}
        </span>
      </button>

      {open ? (
        <div
          ref={menuRef}
          className="user-menu__dropdown"
          role="menu"
          aria-label={displayName}
        >
          <div className="user-menu__header">
            <span className="user-menu__avatar user-menu__avatar--lg" aria-hidden="true">
              {initials}
            </span>
            <div className="user-menu__identity">
              <strong className="user-menu__name">{displayName}</strong>
              {email ? (
                <span className="user-menu__meta">{email}</span>
              ) : roleLabel ? (
                <span className="user-menu__meta">{roleLabel}</span>
              ) : null}
              {email && roleLabel ? <span className="user-menu__role">{roleLabel}</span> : null}
            </div>
          </div>

          <div className="user-menu__divider" role="separator" />

          <Link
            to="/app/settings"
            role="menuitem"
            className="user-menu__item"
            onClick={() => setOpen(false)}
          >
            <Settings width={16} height={16} strokeWidth={1.8} aria-hidden="true" />
            <span>{t('shell.tools.settings')}</span>
          </Link>

          <button
            type="button"
            role="menuitem"
            className="user-menu__item"
            onClick={() => {
              setOpen(false);
              openHelpCenter();
            }}
          >
            <HelpCircle width={16} height={16} strokeWidth={1.8} aria-hidden="true" />
            <span>{t('help.center.open')}</span>
          </button>

          <div className="user-menu__divider" role="separator" />

          <button
            type="button"
            role="menuitem"
            className="user-menu__item user-menu__item--danger"
            onClick={() => {
              setOpen(false);
              signOut();
            }}
          >
            <LogOut width={16} height={16} strokeWidth={1.8} aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
