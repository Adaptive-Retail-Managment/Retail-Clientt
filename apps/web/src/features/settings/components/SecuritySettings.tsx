import { useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Card, Form, FormSection, TextField, Button, useToast } from '../../../components/ui';
import { apiRequestOrThrow } from '../../../lib/api-client';
import '../settings-section.css';

const EyeIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

const EyeOffIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 5.07m-6.72-2.07a3 3 0 1 1-4.24-4.24" />
    <line x1="1" y1="1" x2="23" y2="23" />
  </svg>
);

interface PasswordFormData {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export function SecuritySettings() {
  const { t } = useTranslation();
  const { push } = useToast();
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState<PasswordFormData>({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState({
    current: false,
    new: false,
    confirm: false,
  });
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (formData.newPassword !== formData.confirmPassword) {
      setError(t('settings.security.passwordMismatch'));
      return;
    }

    if (formData.newPassword.length < 8) {
      setError(t('settings.security.passwordTooShort'));
      return;
    }

    const hasUpper = /[A-Z]/.test(formData.newPassword);
    const hasLower = /[a-z]/.test(formData.newPassword);
    const hasNumber = /\d/.test(formData.newPassword);

    if (!hasUpper || !hasLower || !hasNumber) {
      setError(t('settings.security.passwordRequirements'));
      return;
    }

    setSaving(true);
    try {
      await apiRequestOrThrow('/v1/auth/me/password', {
        method: 'POST',
        body: JSON.stringify(formData),
      });
      push(t('settings.security.passwordChanged'), 'success');
      setFormData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('settings.security.passwordError');
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="settings-section">
      <h2>{t('settings.security.title')}</h2>
      <p className="settings-section__sub">{t('settings.security.sub')}</p>

      <Card>
        <Form onSubmit={handleSubmit}>
          <FormSection>
            <TextField
              label={t('settings.security.currentPassword')}
              type={showPassword.current ? 'text' : 'password'}
              value={formData.currentPassword}
              onChange={(e) => setFormData({ ...formData, currentPassword: e.target.value })}
              required
              endAdornment={
                <button
                  type="button"
                  onClick={() =>
                    setShowPassword({ ...showPassword, current: !showPassword.current })
                  }
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}
                >
                  {showPassword.current ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              }
            />
            <TextField
              label={t('settings.security.newPassword')}
              type={showPassword.new ? 'text' : 'password'}
              value={formData.newPassword}
              onChange={(e) => setFormData({ ...formData, newPassword: e.target.value })}
              required
              endAdornment={
                <button
                  type="button"
                  onClick={() => setShowPassword({ ...showPassword, new: !showPassword.new })}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}
                >
                  {showPassword.new ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              }
            />
            <TextField
              label={t('settings.security.confirmPassword')}
              type={showPassword.confirm ? 'text' : 'password'}
              value={formData.confirmPassword}
              onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
              required
              endAdornment={
                <button
                  type="button"
                  onClick={() =>
                    setShowPassword({ ...showPassword, confirm: !showPassword.confirm })
                  }
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}
                >
                  {showPassword.confirm ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              }
            />
          </FormSection>

          {error && (
            <div style={{ marginTop: '16px', color: '#dc2626', fontSize: '14px' }}>{error}</div>
          )}

          <div style={{ marginTop: '24px' }}>
            <Button type="submit" loading={saving} disabled={saving}>
              {t('settings.security.changePassword')}
            </Button>
          </div>
        </Form>

        <div style={{ marginTop: '32px', paddingTop: '32px', borderTop: '1px solid #e5e5e5' }}>
          <h3>{t('settings.security.sessionSecurity')}</h3>
          <p className="settings-pref-group__sub">{t('settings.security.sessionNote')}</p>
          <Button variant="secondary" onClick={() => {}}>
            {t('settings.security.logoutAll')}
          </Button>
        </div>
      </Card>
    </div>
  );
}
