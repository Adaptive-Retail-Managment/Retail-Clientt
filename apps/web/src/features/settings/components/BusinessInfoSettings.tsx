import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useSession } from '../../../app/contexts/session';
import { Card, Form, FormSection, TextField, Button, useToast } from '../../../components/ui';
import { apiRequestOrThrow } from '../../../lib/api-client';
import '../settings-section.css';

interface BusinessData {
  id: string;
  name: string;
  description?: string;
  phone?: string;
  email?: string;
  address?: string;
  type: string;
  status: string;
}

export function BusinessInfoSettings() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const { session } = useSession();
  const { push } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    phone: '',
    email: '',
    address: '',
  });

  const businessId = workspace.activeBusinessId;
  const membership = session.memberships.find((m) => m.businessId === businessId);
  const isOwner = membership?.role === 'owner';

  const loadBusiness = useCallback(async () => {
    if (!businessId) return;

    try {
      setLoading(true);
      const response = await apiRequestOrThrow<BusinessData>(`/v1/businesses/${businessId}`);
      if (response) {
        setFormData({
          name: response.name || '',
          description: response.description || '',
          phone: response.phone || '',
          email: response.email || '',
          address: response.address || '',
        });
      }
    } catch (_error) {
      push(t('settings.business.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  }, [businessId, push, t]);

  useEffect(() => {
    if (businessId && isOwner) {
      loadBusiness();
    }
  }, [businessId, isOwner, loadBusiness]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId) return;

    try {
      setSaving(true);
      await apiRequestOrThrow<BusinessData>(`/v1/businesses/${businessId}`, {
        method: 'PATCH',
        body: JSON.stringify(formData),
      });
      push(t('settings.business.saveSuccess'), 'success');
      await loadBusiness();
    } catch (_error) {
      push(t('settings.business.saveError'), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!isOwner) {
    return (
      <div className="settings-section">
        <p className="settings-section__permission-message">
          {t('settings.business.noPermission')}
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="settings-section">
        <div className="settings-section__loading">Loading...</div>
      </div>
    );
  }

  return (
    <div className="settings-section">
      <Card className="settings-section__card">
        <div className="settings-section__header">
          <h2>{t('settings.business.title')}</h2>
          <p className="settings-section__description">{t('settings.business.description')}</p>
        </div>

        <Form onSubmit={handleSubmit}>
          <FormSection>
            <TextField
              label={t('settings.business.name')}
              value={formData.name}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setFormData({ ...formData, name: e.target.value })
              }
              required
            />

            <TextField
              label="Description"
              value={formData.description}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setFormData({ ...formData, description: e.target.value })
              }
            />

            <TextField
              label={t('settings.business.phone')}
              value={formData.phone}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setFormData({ ...formData, phone: e.target.value })
              }
            />

            <TextField
              label={t('settings.business.email')}
              type="email"
              value={formData.email}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setFormData({ ...formData, email: e.target.value })
              }
            />

            <TextField
              label={t('settings.business.address')}
              value={formData.address}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setFormData({ ...formData, address: e.target.value })
              }
            />
          </FormSection>

          <div className="settings-section__actions">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </Form>
      </Card>
    </div>
  );
}
