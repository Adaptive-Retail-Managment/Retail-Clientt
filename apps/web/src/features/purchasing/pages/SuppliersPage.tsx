import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Alert,
  Badge,
  Button,
  Card,
  CheckboxField,
  Dialog,
  EmptyState,
  Form,
  FormGrid,
  FormSection,
  Pagination,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TextAreaField,
  TextField,
  useToast,
} from '../../../components/ui';
import { INDUSTRIES } from '../../onboarding/components/IndustryCard';
import { useWorkspace } from '../../../app/contexts/workspace';
import { usePurchasingService, useSuppliers } from '../hooks/use-purchasing';
import { DemoPurchasingError } from '../api/demo-purchasing.service';
import type { IndustryId } from '../../onboarding/api/onboarding.service';
import type { Supplier, SupplierInput, SupplierStatus } from '../api/purchasing.types';
import { validateEmail, validatePhone, validateRequiredString } from '../../../lib/validation';

const PAGE_SIZE = 10;

function industryLabel(t: (k: TranslationKey) => string, id: IndustryId) {
  return t(`onboarding.industry.${id}.name` as TranslationKey);
}

interface FormState {
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  industries: IndustryId[];
  paymentTerms: string;
  notes: string;
}

const EMPTY_FORM: FormState = {
  name: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
  industries: [],
  paymentTerms: '',
  notes: '',
};

export function SupplierFormDialog({
  businessId,
  supplier,
  onClose,
  onSaved,
}: {
  businessId: string;
  supplier: Supplier | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const ctx = usePurchasingService();
  const { push } = useToast();
  const [form, setForm] = useState<FormState>(() =>
    supplier
      ? {
          name: supplier.name,
          contactPerson: supplier.contactPerson ?? '',
          phone: supplier.phone ?? '',
          email: supplier.email ?? '',
          address: supplier.address ?? '',
          industries: supplier.industries,
          paymentTerms: supplier.paymentTerms ?? '',
          notes: supplier.notes ?? '',
        }
      : EMPTY_FORM,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  const toggleIndustry = (id: IndustryId) =>
    set({
      industries: form.industries.includes(id)
        ? form.industries.filter((i) => i !== id)
        : [...form.industries, id],
    });

  const submit = async () => {
    // Validate form fields
    const errors: Record<string, string> = {};
    
    // Validate name
    const nameError = validateRequiredString(form.name, 2, 200);
    if (nameError) errors.name = t(nameError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    
    // Validate email if provided
    if (form.email.trim()) {
      const emailError = validateEmail(form.email);
      if (emailError) errors.email = t(emailError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    }
    
    // Validate phone if provided
    if (form.phone.trim()) {
      const phoneError = validatePhone(form.phone);
      if (phoneError) errors.phone = t(phoneError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    }
    
    // Validate industry selection
    if (form.industries.length === 0) {
      errors.industries = t('validation.error.atLeastOne');
    }
    
    if (Object.keys(errors).length > 0) {
      setError(Object.values(errors).join(', '));
      return;
    }
    
    setError(null);
    const input: SupplierInput = {
      name: form.name,
      contactPerson: form.contactPerson || undefined,
      phone: form.phone || undefined,
      email: form.email || undefined,
      address: form.address || undefined,
      industries: form.industries,
      paymentTerms: form.paymentTerms || undefined,
      notes: form.notes || undefined,
    };
    setBusy(true);
    try {
      if (supplier) {
        await ctx.service.updateSupplier(businessId, supplier.id, input);
        push(t('purchasing.supplier.toast.updated'), 'success');
      } else {
        await ctx.service.createSupplier(businessId, input);
        push(t('purchasing.supplier.toast.created'), 'success');
      }
      onSaved();
    } catch (e) {
      setError(e instanceof DemoPurchasingError ? e.message : t('purchasing.common.error'));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      size="md"
      onClose={onClose}
      title={
        supplier ? t('purchasing.supplier.formTitle.edit') : t('purchasing.supplier.formTitle.new')
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('purchasing.common.cancel')}
          </Button>
          <Button onClick={() => void submit()} disabled={busy} loading={busy}>
            {t('purchasing.common.save')}
          </Button>
        </>
      }
    >
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        noValidate
      >
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <FormSection>
          <TextField
            label={t('purchasing.supplier.field.name')}
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            autoComplete="organization"
            required
          />
          <FormGrid columns={2}>
            <TextField
              label={t('purchasing.supplier.field.contactPerson')}
              value={form.contactPerson}
              onChange={(e) => set({ contactPerson: e.target.value })}
              autoComplete="name"
            />
            <TextField
              label={t('purchasing.supplier.field.phone')}
              type="tel"
              value={form.phone}
              onChange={(e) => set({ phone: e.target.value })}
              autoComplete="tel"
            />
          </FormGrid>
          <FormGrid columns={2}>
            <TextField
              label={t('purchasing.supplier.field.email')}
              type="email"
              value={form.email}
              onChange={(e) => set({ email: e.target.value })}
              autoComplete="email"
            />
            <TextField
              label={t('purchasing.supplier.field.address')}
              value={form.address}
              onChange={(e) => set({ address: e.target.value })}
              autoComplete="street-address"
            />
          </FormGrid>
        </FormSection>

        <FormSection title={t('purchasing.supplier.field.industries')}>
          <FormGrid columns={2}>
            {INDUSTRIES.map((id) => (
              <CheckboxField
                key={id}
                label={industryLabel(t, id)}
                checked={form.industries.includes(id)}
                onChange={() => toggleIndustry(id)}
              />
            ))}
          </FormGrid>
        </FormSection>

        <FormSection>
          <TextField
            label={t('purchasing.supplier.field.paymentTerms')}
            value={form.paymentTerms}
            onChange={(e) => set({ paymentTerms: e.target.value })}
          />
          <TextAreaField
            label={t('purchasing.supplier.field.notes')}
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
            rows={2}
          />
        </FormSection>
      </Form>
    </Dialog>
  );
}

/** Supplier directory — search, filters, create/edit, activate/deactivate. */
export function SuppliersPage() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const ctx = usePurchasingService();
  const businessId = workspace.activeBusinessId;

  const [q, setQ] = useState('');
  const [status, setStatus] = useState<SupplierStatus | 'all'>('all');
  const [industry, setIndustry] = useState<IndustryId | 'all'>('all');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);

  const query = useMemo(
    () => ({
      q: q || undefined,
      status,
      industry,
      page,
      pageSize: PAGE_SIZE,
    }),
    [q, status, industry, page],
  );
  const suppliers = useSuppliers(ctx.service, businessId, query);

  const toggleStatus = async (s: Supplier) => {
    if (!businessId) return;
    try {
      await ctx.service.setSupplierStatus(
        businessId,
        s.id,
        s.status === 'active' ? 'inactive' : 'active',
      );
      suppliers.refresh();
    } catch {
      // surfaced via refresh state; keep UI stable
    }
  };

  return (
    <div className="page-stack">
      <header className="page-header" data-tour="suppliers-header">
        <div>
          <h1>{t('purchasing.suppliers.title')}</h1>
          <p className="page-header__sub">{t('purchasing.suppliers.subtitle')}</p>
        </div>
        {ctx.canManageSuppliers && businessId ? (
          <Button onClick={() => setEditing('new')}>{t('purchasing.suppliers.new')}</Button>
        ) : null}
      </header>

      <Card>
        <div className="purchasing-filters">
          <TextField
            label={t('purchasing.common.search')}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <label className="field">
            <span className="field__label">{t('purchasing.common.status')}</span>
            <select
              className="field__input"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as SupplierStatus | 'all');
                setPage(1);
              }}
            >
              <option value="all">{t('purchasing.common.all')}</option>
              <option value="active">{t('purchasing.suppliers.status.active')}</option>
              <option value="inactive">{t('purchasing.suppliers.status.inactive')}</option>
            </select>
          </label>
          <label className="field">
            <span className="field__label">{t('purchasing.suppliers.filter.industry')}</span>
            <select
              className="field__input"
              value={industry}
              onChange={(e) => {
                setIndustry(e.target.value as IndustryId | 'all');
                setPage(1);
              }}
            >
              <option value="all">{t('purchasing.common.all')}</option>
              {INDUSTRIES.map((id) => (
                <option key={id} value={id}>
                  {industryLabel(t, id)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {suppliers.status === 'loading' || suppliers.status === 'idle' ? (
          <Skeleton height="20rem" />
        ) : suppliers.status === 'error' ? (
          <EmptyState title={t('purchasing.common.error')} description="" />
        ) : !suppliers.data?.items.length ? (
          <EmptyState title={t('purchasing.suppliers.empty')} description="" />
        ) : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{t('purchasing.suppliers.col.name')}</TH>
                  <TH>{t('purchasing.suppliers.col.contact')}</TH>
                  <TH>{t('purchasing.suppliers.col.phone')}</TH>
                  <TH>{t('purchasing.suppliers.col.status')}</TH>
                  <TH>{t('purchasing.suppliers.col.updated')}</TH>
                  <TH>{t('purchasing.common.actions')}</TH>
                </TR>
              </THead>
              <TBody>
                {suppliers.data.items.map((s) => (
                  <TR key={s.id}>
                    <TD>
                      <Link to={`/app/purchasing/suppliers/${s.id}`}>{s.name}</Link>
                    </TD>
                    <TD>
                      {s.contactPerson ?? '—'}
                      {s.email ? <div className="muted">{s.email}</div> : null}
                    </TD>
                    <TD>{s.phone ?? '—'}</TD>
                    <TD>
                      <Badge tone={s.status === 'active' ? 'success' : 'neutral'}>
                        {t(`purchasing.suppliers.status.${s.status}` as TranslationKey)}
                      </Badge>
                    </TD>
                    <TD>{new Date(s.updatedAt).toLocaleDateString()}</TD>
                    <TD>
                      <div className="inv-row-actions">
                        {ctx.canManageSuppliers ? (
                          <>
                            <Button
                              variant="ghost"
                              className="btn--sm"
                              onClick={() => setEditing(s)}
                            >
                              {t('purchasing.common.edit')}
                            </Button>
                            <Button
                              variant="ghost"
                              className="btn--sm"
                              onClick={() => void toggleStatus(s)}
                            >
                              {s.status === 'active'
                                ? t('purchasing.supplier.deactivate')
                                : t('purchasing.supplier.activate')}
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination
              page={suppliers.data.page}
              pageCount={Math.max(1, Math.ceil(suppliers.data.total / suppliers.data.pageSize))}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>

      {editing && businessId ? (
        <SupplierFormDialog
          businessId={businessId}
          supplier={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            suppliers.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
