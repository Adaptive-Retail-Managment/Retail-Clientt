import { useState, useEffect } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useSession } from '../../../app/contexts/session';
import {
  Card,
  Form,
  FormSection,
  TextField,
  Button,
  useToast,
} from '../../../components/ui';
import { apiRequestOrThrow } from '../../../lib/api-client';
import '../settings-section.css';

interface ProfileFormData {
  firstName: string;
  lastName: string;
  phone: string;
}

export function ProfileSettings() {
  const { t } = useTranslation();
  const { session } = useSession();
  const { push } = useToast();
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState<ProfileFormData>({
    firstName: '',
    lastName: '',
    phone: '',
  });

  useEffect(() => {
    if (session.user) {
      const names = session.user.displayName.split(' ');
      setFormData({
        firstName: names[0] || '',
        lastName: names.slice(1).join(' ') || '',
        phone: '',
      });
    }
  }, [session.user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequestOrThrow('/v1/auth/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: formData.firstName,
          lastName: formData.lastName,
          phone: formData.phone || undefined,
        }),
      });
      push(t('settings.profile.saved'), 'success');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('settings.profile.saveError');
      push(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="settings-section">
      <h2>{t('settings.profile.title')}</h2>
      <p className="settings-section__sub">{t('settings.profile.sub')}</p>

      <Card>
        <Form onSubmit={handleSubmit}>
          <FormSection>
            <TextField
              label={t('settings.profile.firstName')}
              value={formData.firstName}
              onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
              required
            />
            <TextField
              label={t('settings.profile.lastName')}
              value={formData.lastName}
              onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
              required
            />
            <TextField
              label={t('settings.profile.phone')}
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              placeholder="+251911000001"
            />
          </FormSection>
          <div style={{ marginTop: '24px' }}>
            <Button type="submit" loading={saving} disabled={saving}>
              {t('settings.save')}
            </Button>
          </div>
        </Form>
      </Card>

      <Card style={{ marginTop: '24px' }}>
        <h3>{t('settings.profile.accountInfo')}</h3>
        <dl className="settings-facts">
          <div>
            <dt>{t('settings.profile.email')}</dt>
            <dd>{session.user?.email || '—'}</dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}
