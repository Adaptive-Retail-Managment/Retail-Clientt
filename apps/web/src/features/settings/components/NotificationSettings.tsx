import { useState, useEffect } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Card, Button, Spinner, useToast } from '../../../components/ui';
import { apiRequestOrThrow } from '../../../lib/api-client';
import '../settings-section.css';

interface NotificationPreference {
  id: string;
  channel: string;
  category: string;
  isEnabled: boolean;
  updatedAt: string;
}

const NOTIFICATION_CATEGORIES = [
  { id: 'low_stock', label: 'Low Stock Alerts' },
  { id: 'sales_summary', label: 'Sales Summaries' },
  { id: 'subscription', label: 'Subscription & Billing' },
  { id: 'employee_invitation', label: 'Employee Invitations' },
  { id: 'business_update', label: 'Business Updates' },
  { id: 'payment', label: 'Payment Notifications' },
];

const CHANNELS = ['IN_APP', 'EMAIL'];

export function NotificationSettings() {
  const { t } = useTranslation();
  const { push } = useToast();
  const [loading, setLoading] = useState(false);
  const [preferences, setPreferences] = useState<NotificationPreference[]>([]);
  const [updating, setUpdating] = useState<string | null>(null);

  const loadPreferences = async () => {
    setLoading(true);
    try {
      const data = await apiRequestOrThrow<NotificationPreference[]>(
        '/v1/notifications/preferences',
      );
      setPreferences(data || []);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('settings.notifications.loadError');
      push(message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPreferences();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggle = async (channel: string, category: string, currentEnabled: boolean) => {
    setUpdating(`${channel}-${category}`);
    try {
      await apiRequestOrThrow('/v1/notifications/preferences', {
        method: 'POST',
        body: JSON.stringify({
          channel,
          category,
          isEnabled: !currentEnabled,
        }),
      });
      await loadPreferences();
      push(t('settings.preferences.preferenceSaved'), 'success');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('settings.preferences.saveError');
      push(message, 'error');
    } finally {
      setUpdating(null);
    }
  };

  const handleReset = async () => {
    if (!confirm(t('settings.notifications.resetConfirm'))) return;
    setUpdating('reset');
    try {
      await apiRequestOrThrow('/v1/notifications/preferences/reset', {
        method: 'POST',
      });
      await loadPreferences();
      push(t('settings.notifications.resetSuccess'), 'success');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('settings.notifications.resetError');
      push(message, 'error');
    } finally {
      setUpdating(null);
    }
  };

  const getPreference = (channel: string, category: string) => {
    return preferences.find((p) => p.channel === channel && p.category === category);
  };

  if (loading) {
    return <Spinner label={t('settings.loading')} />;
  }

  return (
    <div className="settings-section">
      <h2>{t('settings.notifications.title')}</h2>
      <p className="settings-section__sub">{t('settings.notifications.sub')}</p>

      <Card>
        <div style={{ marginBottom: '24px' }}>
          <Button
            variant="secondary"
            onClick={() => void handleReset()}
            disabled={updating === 'reset'}
          >
            {t('settings.notifications.resetDefaults')}
          </Button>
        </div>

        {NOTIFICATION_CATEGORIES.map((category) => (
          <div key={category.id} className="settings-notif-category">
            <h3>{category.label}</h3>
            <div className="settings-notif-channels">
              {CHANNELS.map((channel) => {
                const pref = getPreference(channel, category.id);
                const isUpdating = updating === `${channel}-${category.id}`;
                return (
                  <div key={channel} className="settings-notif-channel">
                    <span className="settings-notif-channel__label">{channel}</span>
                    <button
                      type="button"
                      className={`settings-notif-toggle${pref?.isEnabled ? ' is-enabled' : ''}`}
                      onClick={() =>
                        void handleToggle(channel, category.id, pref?.isEnabled ?? true)
                      }
                      disabled={isUpdating}
                      aria-pressed={pref?.isEnabled ?? true}
                    >
                      {isUpdating
                        ? t('settings.working')
                        : pref?.isEnabled
                          ? 'Enabled'
                          : 'Disabled'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}
