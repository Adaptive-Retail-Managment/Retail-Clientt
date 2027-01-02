import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Button, Spinner, useToast } from '../../../components/ui';
import { apiRequestOrThrow } from '../../../lib/api-client';
import '../settings-section.css';
import '../notification-settings.css';

interface NotificationPreference {
  id: string;
  channel: string;
  category: string;
  isEnabled: boolean;
  updatedAt: string;
}

interface CategoryConfig {
  id: string;
  label: string;
  description: string;
  icon: React.ReactNode;
  iconBg: string;
}

const CATEGORIES: CategoryConfig[] = [
  {
    id: 'low_stock',
    label: 'Low Stock Alerts',
    description: 'Get notified when product stock falls below the minimum threshold.',
    iconBg: '#fff1f2',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
          stroke="#ef4444"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="12"
          y1="9"
          x2="12"
          y2="13"
          stroke="#ef4444"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <line
          x1="12"
          y1="17"
          x2="12.01"
          y2="17"
          stroke="#ef4444"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'sales_summary',
    label: 'Sales Summaries',
    description: 'Receive periodic sales performance reports.',
    iconBg: '#f0fdf4',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <polyline
          points="22 12 18 12 15 21 9 3 6 12 2 12"
          stroke="#22c55e"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'subscription',
    label: 'Subscription & Billing',
    description: 'Get updates about your subscription status and billing.',
    iconBg: '#f5f3ff',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="1" y="4" width="22" height="16" rx="2" ry="2" stroke="#8b5cf6" strokeWidth="2" />
        <line x1="1" y1="10" x2="23" y2="10" stroke="#8b5cf6" strokeWidth="2" />
      </svg>
    ),
  },
  {
    id: 'employee_invitation',
    label: 'Employee Invitations',
    description: 'Get notified when new employees are invited or added.',
    iconBg: '#eff6ff',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"
          stroke="#3b82f6"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="9" cy="7" r="4" stroke="#3b82f6" strokeWidth="2" />
        <line
          x1="19"
          y1="8"
          x2="19"
          y2="14"
          stroke="#3b82f6"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <line
          x1="22"
          y1="11"
          x2="16"
          y2="11"
          stroke="#3b82f6"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'business_update',
    label: 'Business Updates',
    description: 'Receive important updates about your business and new features.',
    iconBg: '#fff7ed',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
          stroke="#f97316"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points="9 22 9 12 15 12 15 22"
          stroke="#f97316"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'payment',
    label: 'Payment Notifications',
    description: 'Get notified about payment transactions and renewals.',
    iconBg: '#f0fdf4',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="1" y="4" width="22" height="16" rx="2" ry="2" stroke="#16a34a" strokeWidth="2" />
        <line x1="1" y1="10" x2="23" y2="10" stroke="#16a34a" strokeWidth="2" />
      </svg>
    ),
  },
];

/** iOS-style toggle switch */
function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  disabled: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`notif-toggle${checked ? ' notif-toggle--on' : ''}`}
    >
      <span className="notif-toggle__thumb" />
    </button>
  );
}

/** Individual channel checkbox pill */
function ChannelPill({
  channel,
  checked,
  onChange,
  disabled,
}: {
  channel: string;
  checked: boolean;
  onChange: () => void;
  disabled: boolean;
}) {
  const icon =
    channel === 'IN_APP' ? (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="2" y="3" width="20" height="14" rx="2" stroke="currentColor" strokeWidth="2" />
        <line
          x1="8"
          y1="21"
          x2="16"
          y2="21"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <line
          x1="12"
          y1="17"
          x2="12"
          y2="21"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    ) : (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"
          stroke="currentColor"
          strokeWidth="2"
        />
        <polyline points="22,6 12,13 2,6" stroke="currentColor" strokeWidth="2" />
      </svg>
    );

  return (
    <label className={`notif-channel-pill${checked ? ' notif-channel-pill--on' : ''}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className="notif-channel-pill__input"
        aria-label={channel === 'IN_APP' ? 'In-App' : 'Email'}
      />
      <span
        className={`notif-channel-pill__check${checked ? ' notif-channel-pill__check--on' : ''}`}
      >
        {checked && (
          <svg width="9" height="9" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path
              d="M2 6l3 3 5-5"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
      {icon}
      <span className="notif-channel-pill__label">{channel === 'IN_APP' ? 'In-App' : 'Email'}</span>
    </label>
  );
}

export function NotificationSettings() {
  const { t } = useTranslation();
  const { push } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Local draft state — only sent on "Save Changes"
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [original, setOriginal] = useState<Record<string, boolean>>({});

  const buildKey = (channel: string, category: string) => `${channel}::${category}`;

  const loadPreferences = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequestOrThrow<NotificationPreference[]>(
        '/v1/notifications/preferences',
      );
      const map: Record<string, boolean> = {};
      // Default all to true when no preference row exists yet
      for (const cat of CATEGORIES) {
        for (const ch of ['IN_APP', 'EMAIL']) {
          map[buildKey(ch, cat.id)] = true;
        }
      }
      for (const p of data ?? []) {
        map[buildKey(p.channel, p.category)] = p.isEnabled;
      }
      setOriginal(map);
      setDraft(map);
    } catch (err: unknown) {
      push(err instanceof Error ? err.message : t('settings.notifications.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  }, [push, t]);

  useEffect(() => {
    void loadPreferences();
  }, [loadPreferences]);

  /** Toggle whether the entire category (both channels) is on/off. */
  const handleCategoryToggle = (categoryId: string) => {
    const inApp = draft[buildKey('IN_APP', categoryId)] ?? true;
    const email = draft[buildKey('EMAIL', categoryId)] ?? true;
    const allOn = inApp && email;
    setDraft((prev) => ({
      ...prev,
      [buildKey('IN_APP', categoryId)]: !allOn,
      [buildKey('EMAIL', categoryId)]: !allOn,
    }));
  };

  /** Toggle a single channel for a category. */
  const handleChannelToggle = (channel: string, categoryId: string) => {
    const key = buildKey(channel, categoryId);
    setDraft((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isCategoryOn = (categoryId: string) =>
    (draft[buildKey('IN_APP', categoryId)] ?? true) ||
    (draft[buildKey('EMAIL', categoryId)] ?? true);

  const isDirty = JSON.stringify(draft) !== JSON.stringify(original);

  const handleSave = async () => {
    setSaving(true);
    try {
      // Only send pairs that changed
      const changed = Object.entries(draft).filter(([k, v]) => original[k] !== v);
      await Promise.all(
        changed.map(([key, isEnabled]) => {
          const [channel, category] = key.split('::');
          return apiRequestOrThrow('/v1/notifications/preferences', {
            method: 'POST',
            body: { channel, category, isEnabled },
          });
        }),
      );
      setOriginal(draft);
      push(t('settings.preferences.preferenceSaved'), 'success');
    } catch (err: unknown) {
      push(err instanceof Error ? err.message : t('settings.preferences.saveError'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!confirm(t('settings.notifications.resetConfirm'))) return;
    setResetting(true);
    try {
      const data = await apiRequestOrThrow<NotificationPreference[]>(
        '/v1/notifications/preferences/reset',
        { method: 'POST' },
      );
      const map: Record<string, boolean> = {};
      for (const p of data ?? []) {
        map[buildKey(p.channel, p.category)] = p.isEnabled;
      }
      setOriginal(map);
      setDraft(map);
      push(t('settings.notifications.resetSuccess'), 'success');
    } catch (err: unknown) {
      push(err instanceof Error ? err.message : t('settings.notifications.resetError'), 'error');
    } finally {
      setResetting(false);
    }
  };

  if (loading) {
    return (
      <div className="settings-section">
        <Spinner label={t('settings.loading')} />
      </div>
    );
  }

  return (
    <div className="settings-section">
      {/* Header */}
      <div className="notif-header">
        <div className="notif-header__icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"
              stroke="#4f46e5"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M13.73 21a2 2 0 0 1-3.46 0"
              stroke="#4f46e5"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div>
          <h2 className="notif-header__title">Notification Preferences</h2>
          <p className="notif-header__sub">Choose which notifications you receive and how.</p>
        </div>
        <button
          type="button"
          className="notif-reset-btn"
          onClick={() => void handleReset()}
          disabled={resetting}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <polyline
              points="1 4 1 10 7 10"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M3.51 15a9 9 0 1 0 .49-5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {resetting ? 'Resetting…' : 'Reset to Defaults'}
        </button>
      </div>

      {/* Category rows */}
      <div className="notif-list">
        {CATEGORIES.map((cat) => {
          const inAppOn = draft[buildKey('IN_APP', cat.id)] ?? true;
          const emailOn = draft[buildKey('EMAIL', cat.id)] ?? true;
          const categoryOn = isCategoryOn(cat.id);

          return (
            <div key={cat.id} className={`notif-row${categoryOn ? '' : ' notif-row--off'}`}>
              {/* Left: icon + text */}
              <div className="notif-row__left">
                <div className="notif-row__icon" style={{ background: cat.iconBg }}>
                  {cat.icon}
                </div>
                <div>
                  <div className="notif-row__label">{cat.label}</div>
                  <div className="notif-row__desc">{cat.description}</div>
                </div>
              </div>

              {/* Right: channel pills + master toggle */}
              <div className="notif-row__right">
                <div className="notif-row__channels">
                  <ChannelPill
                    channel="IN_APP"
                    checked={inAppOn}
                    onChange={() => handleChannelToggle('IN_APP', cat.id)}
                    disabled={saving || resetting}
                  />
                  <ChannelPill
                    channel="EMAIL"
                    checked={emailOn}
                    onChange={() => handleChannelToggle('EMAIL', cat.id)}
                    disabled={saving || resetting}
                  />
                </div>
                <Toggle
                  checked={categoryOn}
                  onChange={() => handleCategoryToggle(cat.id)}
                  disabled={saving || resetting}
                  label={`Toggle ${cat.label}`}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer save */}
      <div className="notif-footer">
        <Button onClick={() => void handleSave()} disabled={saving || !isDirty} loading={saving}>
          {saving ? 'Saving…' : '✓ Save Changes'}
        </Button>
      </div>
    </div>
  );
}
