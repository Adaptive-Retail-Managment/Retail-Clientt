import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Badge, Button, useToast } from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { getBusinessContextService } from '../../../lib/service-factories';
import type { BusinessProfile } from '../../dashboard/api/business-context.service';
import type { SalesService } from '../api/sales.service';
import { useRegisterConfig } from '../hooks/use-sales';

/**
 * Branch register automation settings — visible to OWNER/MANAGER only
 * (branch.manage / branch.operations, enforced again by the backend).
 * Configures auto-open, the default opening float, variance review threshold,
 * stale-session window and per-register float overrides.
 */
export function RegisterConfigCard({
  service,
  businessId,
}: {
  service: SalesService;
  businessId: string | null;
}) {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const { push } = useToast();

  const [open, setOpen] = useState(false);
  const [branchId, setBranchId] = useState(workspace.activeBranchId ?? '');
  const [profiles, setProfiles] = useState<BusinessProfile[]>([]);
  const config = useRegisterConfig(service, businessId, branchId || null);

  const [autoOpen, setAutoOpen] = useState(true);
  const [float, setFloat] = useState('');
  const [threshold, setThreshold] = useState('100');
  const [stale, setStale] = useState('24');
  const [termEdits, setTermEdits] = useState<Record<string, { name: string; float: string }>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getBusinessContextService()
      .listProfiles()
      .then((list) => {
        if (!cancelled) setProfiles(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const branches = useMemo(
    () => profiles.find((p) => p.businessId === businessId)?.branches ?? [],
    [profiles, businessId],
  );

  // Default to the first branch when none is selected yet.
  useEffect(() => {
    if (!branchId && branches.length > 0) setBranchId(branches[0]!.branchId);
  }, [branchId, branches]);

  // Hydrate the form whenever the config for the selected branch loads.
  useEffect(() => {
    const c = config.data;
    if (!c) return;
    setAutoOpen(c.autoOpen);
    setFloat(c.openingFloat === null ? '' : String(c.openingFloat));
    setThreshold(String(c.varianceReviewThreshold));
    setStale(String(c.staleHours));
    setTermEdits(
      Object.fromEntries(
        c.terminals.map((term) => [
          term.id,
          {
            name: term.name,
            float: term.defaultOpeningFloat === null ? '' : String(term.defaultOpeningFloat),
          },
        ]),
      ),
    );
  }, [config.data]);

  const save = async () => {
    if (!businessId || !branchId) return;
    setBusy(true);
    try {
      await service.updateRegisterConfig(businessId, branchId, {
        autoOpen,
        openingFloat: float.trim() === '' ? null : Number(float),
        varianceReviewThreshold: Number(threshold) || 0,
        staleHours: Number(stale) || 24,
      });
      config.refresh();
      push(t('sales.settingsSaved'), 'success');
    } catch (e) {
      push(e instanceof Error ? e.message : t('sales.settingsFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveTerminal = async (terminalId: string) => {
    if (!businessId || !branchId) return;
    const edit = termEdits[terminalId];
    if (!edit) return;
    setBusy(true);
    try {
      await service.updateTerminal(businessId, branchId, terminalId, {
        name: edit.name.trim() || undefined,
        defaultOpeningFloat: edit.float.trim() === '' ? null : Number(edit.float),
      });
      config.refresh();
      push(t('sales.settingsSaved'), 'success');
    } catch (e) {
      push(e instanceof Error ? e.message : t('sales.settingsFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!businessId) return null;

  return (
    <section className="ui-card">
      <div className="inv-toolbar">
        <div>
          <h2 className="ui-card__title">{t('sales.registerSettings')}</h2>
          <p className="muted inv-toolbar__hint">{t('sales.registerSettingsHint')}</p>
        </div>
        <div className="inv-filters">
          <label className="field">
            <span className="field__label">{t('sales.branch')}</span>
            <select
              className="field__input"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
            >
              {branches.map((b) => (
                <option key={b.branchId} value={b.branchId}>
                  {b.branchName}
                </option>
              ))}
            </select>
          </label>
          <Button variant="secondary" onClick={() => setOpen((v) => !v)}>
            {open ? t('pos.close') : t('sales.configure')}
          </Button>
        </div>
      </div>

      {open ? (
        config.status === 'loading' || config.status === 'idle' ? (
          <p className="muted">{t('purchasing.common.loading')}</p>
        ) : config.status === 'error' ? (
          <p className="muted">{t('sales.loadError')}</p>
        ) : (
          <div className="inv-form">
            <label className="field">
              <span className="field__label">{t('sales.autoOpenRegister')}</span>
              <select
                className="field__input"
                value={autoOpen ? 'yes' : 'no'}
                onChange={(e) => setAutoOpen(e.target.value === 'yes')}
              >
                <option value="yes">{t('sales.enabled')}</option>
                <option value="no">{t('sales.disabled')}</option>
              </select>
            </label>

            <label className="field">
              <span className="field__label">{t('sales.defaultFloat')}</span>
              <input
                className="field__input"
                type="number"
                min={0}
                step={0.01}
                value={float}
                onChange={(e) => setFloat(e.target.value)}
                placeholder={t('sales.floatPlaceholder')}
              />
            </label>

            <label className="field">
              <span className="field__label">{t('sales.varianceThreshold')}</span>
              <input
                className="field__input"
                type="number"
                min={0}
                step={0.01}
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field__label">{t('sales.staleAfterHours')}</span>
              <input
                className="field__input"
                type="number"
                min={1}
                step={1}
                value={stale}
                onChange={(e) => setStale(e.target.value)}
              />
            </label>

            <div className="inv-toolbar">
              <Button onClick={() => void save()} loading={busy}>
                {t('purchasing.common.save')}
              </Button>
            </div>

            {config.data && config.data.terminals.length > 0 ? (
              <>
                <h3 className="ui-card__title">{t('sales.registers')}</h3>
                <div className="pos-terminals">
                  {config.data.terminals.map((term) => {
                    const edit = termEdits[term.id] ?? { name: term.name, float: '' };
                    return (
                      <div key={term.id} className="pos-terminal">
                        <span className="muted">
                          {term.code} · <Badge tone="neutral">{term.status}</Badge>
                        </span>
                        <input
                          className="field__input"
                          type="text"
                          value={edit.name}
                          onChange={(e) =>
                            setTermEdits((m) => ({
                              ...m,
                              [term.id]: { ...edit, name: e.target.value },
                            }))
                          }
                          placeholder={t('sales.terminalName')}
                        />
                        <input
                          className="field__input"
                          type="number"
                          min={0}
                          step={0.01}
                          value={edit.float}
                          onChange={(e) =>
                            setTermEdits((m) => ({
                              ...m,
                              [term.id]: { ...edit, float: e.target.value },
                            }))
                          }
                          placeholder={t('sales.terminalFloat')}
                        />
                        <Button
                          variant="secondary"
                          onClick={() => void saveTerminal(term.id)}
                          loading={busy}
                        >
                          {t('purchasing.common.save')}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : null}
          </div>
        )
      ) : null}
    </section>
  );
}
