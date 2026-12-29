import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Button,
  Card,
  Form,
  FormSection,
  Spinner,
  TextField,
  useToast,
} from '../../../components/ui';
import { apiRequestOrThrow } from '../../../lib/api-client';

const API_V1 = '/api/v1';

interface InvitationInfo {
  businessId: string;
  businessName: string;
  roleCode: string;
  roleName: string;
  email: string;
  expiresAt: string;
  requiresRegistration: boolean;
  requiresLogin: boolean;
  branchIds: string[];
}

/**
 * Accept invitation page — validates token, shows business info,
 * and allows registration/login to accept the invitation.
 */
export function AcceptInvitationPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { push } = useToast();

  const token = searchParams.get('token');
  const [status, setStatus] = useState<'loading' | 'valid' | 'invalid' | 'expired' | 'accepted'>(
    'loading',
  );
  const [invitation, setInvitation] = useState<InvitationInfo | null>(null);
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setStatus('invalid');
      return;
    }

    validateInvitation(token);
  }, [token]);

  const validateInvitation = async (invToken: string) => {
    try {
      const response = await apiRequestOrThrow<InvitationInfo>(
        `${API_V1}/email/invitations/validate`,
        {
          method: 'POST',
          body: JSON.stringify({ token: invToken }),
        },
      );
      setInvitation(response);
      setStatus('valid');
    } catch (err: unknown) {
      if (err instanceof Error && err.message?.includes('expired')) {
        setStatus('expired');
      } else {
        setStatus('invalid');
      }
    }
  };

  const handleAccept = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await apiRequestOrThrow(`${API_V1}/email/invitations/accept`, {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      setStatus('accepted');
      push(t('employees.toast.invited'), 'success');
      setTimeout(() => navigate('/app'), 2000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('employees.error.generic'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async () => {
    setError(null);
    setSubmitting(true);
    try {
      // First register the user
      await apiRequestOrThrow(`${API_V1}/auth/register`, {
        method: 'POST',
        body: JSON.stringify({
          email: invitation!.email,
          password,
          firstName: fullName.split(' ')[0] || fullName,
          lastName: fullName.split(' ').slice(1).join(' ') || '',
        }),
      });

      // Then accept the invitation
      await handleAccept();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('employees.error.generic'));
      setSubmitting(false);
    }
  };

  if (status === 'loading') {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '50vh',
        }}
      >
        <Spinner label={t('invitation.accepting')} />
      </div>
    );
  }

  if (status === 'invalid') {
    return (
      <div style={{ maxWidth: '400px', margin: '100px auto', textAlign: 'center' }}>
        <div style={{ marginBottom: '16px' }}>
          <Alert tone="danger">{t('invitation.invalid')}</Alert>
        </div>
        <Button variant="secondary" onClick={() => navigate('/login')}>
          Go to login
        </Button>
      </div>
    );
  }

  if (status === 'expired') {
    return (
      <div style={{ maxWidth: '400px', margin: '100px auto', textAlign: 'center' }}>
        <div style={{ marginBottom: '16px' }}>
          <Alert tone="danger">{t('invitation.expired')}</Alert>
        </div>
        <Button variant="secondary" onClick={() => navigate('/login')}>
          Go to login
        </Button>
      </div>
    );
  }

  if (status === 'accepted') {
    return (
      <div style={{ maxWidth: '400px', margin: '100px auto', textAlign: 'center' }}>
        <Alert tone="success">{t('invitation.accepted')}</Alert>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '500px', margin: '100px auto', padding: '20px' }}>
      <Card>
        <h1 style={{ marginBottom: '16px' }}>You're invited!</h1>
        <p style={{ marginBottom: '24px', color: '#666' }}>
          You've been invited to join <strong>{invitation?.businessName}</strong> as a{' '}
          <strong>{invitation?.roleName}</strong>.
        </p>

        {error && (
          <div style={{ marginBottom: '16px' }}>
            <Alert tone="danger">{error}</Alert>
          </div>
        )}

        {invitation?.requiresRegistration ? (
          <Form
            onSubmit={(e) => {
              e.preventDefault();
              if (!submitting && fullName && password) {
                void handleRegister();
              }
            }}
            noValidate
          >
            <FormSection>
              <TextField
                label="Full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                autoComplete="name"
              />
              <p style={{ fontSize: '14px', color: '#666', marginTop: '8px' }}>
                Your email is already set to: <strong>{invitation.email}</strong>
              </p>
              <TextField
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="new-password"
              />
            </FormSection>
            <Button
              type="submit"
              loading={submitting}
              disabled={submitting || !fullName || !password}
              style={{ width: '100%' }}
            >
              Create account and accept invitation
            </Button>
          </Form>
        ) : invitation?.requiresLogin ? (
          <div>
            <p style={{ marginBottom: '16px' }}>
              You already have an account. Please log in to accept this invitation.
            </p>
            <Button onClick={() => navigate('/login')} style={{ width: '100%' }}>
              Log in
            </Button>
          </div>
        ) : (
          <Button
            onClick={handleAccept}
            loading={submitting}
            disabled={submitting}
            style={{ width: '100%' }}
          >
            Accept invitation
          </Button>
        )}

        <p style={{ fontSize: '12px', color: '#999', marginTop: '24px', textAlign: 'center' }}>
          This invitation expires on {new Date(invitation?.expiresAt || '').toLocaleDateString()}
        </p>
      </Card>
    </div>
  );
}
