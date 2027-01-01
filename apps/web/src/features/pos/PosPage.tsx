import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, Search, ShoppingCart, Trash2, X } from 'lucide-react';
import { useTranslation } from '../../lib/i18n/i18n';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';
import { ThemeToggle } from '../../components/ThemeToggle';
import { Alert, Badge, Button, Dialog, Skeleton, useToast } from '../../components/ui';
import { useSession } from '../../app/contexts/session';
import { useWorkspace } from '../../app/contexts/workspace';
import type { BusinessProfile } from '../dashboard/api/business-context.service';
import { getBusinessContextService, getCatalogService } from '../../lib/service-factories';
import type { ProductCategory } from '../catalog/api/catalog.types';
import { formatETB } from '../dashboard/lib/format';
import { computeSaleTotals } from './api/pricing';
import type { RegisterSession, Sale } from './api/sales.types';
import type { SalesService } from './api/sales.service';
import {
  usePendingTransactions,
  useRegisterCashiers,
  useRegisterConfig,
  useSalesBusinessProfile,
  useSalesService,
  useSellableItems,
} from './hooks/use-sales';
import { validateNumber } from '../../lib/validation';
import './pos.css';
import { HelpOverlays } from '../help/components/HelpOverlays';
import { ContextualHelp } from '../help/components/ContextualHelp';
import { useHelp } from '../help/help-context';

interface CartLine {
  key: string;
  productId: string;
  variantId?: string;
  name: string;
  variantName?: string;
  sku: string;
  price: number;
  qty: number;
  /** Available qty at the active branch when the line was added. */
  available: number;
}

interface PosPageProps {
  service?: SalesService;
}

/**
 * POS till — full checkout workspace. Consumes the real catalog (via
 * listSellable → active products + authoritative branch stock), the sales
 * service for atomic checkout, register sessions, the durable offline queue
 * and simulated cash/card payments. No real payment processing.
 */
export function PosPage({ service: serviceProp }: PosPageProps) {
  const { t } = useTranslation();
  const { session, signOut } = useSession();
  const { workspace, setActiveBusiness, setActiveBranch } = useWorkspace();
  const ctx = useSalesService();
  const service = serviceProp ?? ctx.service;
  const { push: toast } = useToast();
  const { openHelpCenter } = useHelp();

  const businessId = workspace.activeBusinessId;
  const branchId = workspace.activeBranchId;

  const [profiles, setProfiles] = useState<BusinessProfile[]>([]);
  const [profilesStatus, setProfilesStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [profilesReload, setProfilesReload] = useState(0);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [online, setOnline] = useState(() => navigator.onLine);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [closingCash, setClosingCash] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [closeOpen, setCloseOpen] = useState(false);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [handoverCashier, setHandoverCashier] = useState('');
  const [handoverCash, setHandoverCash] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [movementOpen, setMovementOpen] = useState(false);
  const [movementType, setMovementType] = useState<'CASH_IN' | 'CASH_OUT'>('CASH_IN');
  const [movementAmount, setMovementAmount] = useState('');
  const [movementReason, setMovementReason] = useState('');
  const [registerSession, setRegisterSession] = useState<RegisterSession | null>(null);
  const [sessionStatus, setSessionStatus] = useState<'loading' | 'ready' | 'conflict' | 'error'>(
    'loading',
  );
  const [sessionError, setSessionError] = useState('');
  const [branchGuard, setBranchGuard] = useState(false);
  const prevBranch = useRef(branchId);

  const sellable = useSellableItems(service, businessId, branchId);
  const registerConfig = useRegisterConfig(service, businessId, branchId);
  const registerCashiers = useRegisterCashiers(service, businessId, branchId, handoverOpen);
  const pending = usePendingTransactions(service, businessId);
  const profile = useSalesBusinessProfile(businessId);

  // Business/branch options come from the SAME mode-aware context service the
  // dashboard switcher uses — real API profiles in api mode, demo profiles in
  // demo mode. Never the demo registry directly.
  useEffect(() => {
    let cancelled = false;
    setProfilesStatus('loading');
    void getBusinessContextService()
      .listProfiles()
      .then((list) => {
        if (cancelled) return;
        setProfiles(list);
        setProfilesStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setProfilesStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [profilesReload]);

  useEffect(() => {
    if (!businessId) {
      setCategories([]);
      return;
    }

    let cancelled = false;

    void getCatalogService()
      .listCategories(businessId)
      .then((list) => {
        if (!cancelled) {
          setCategories(list.filter((c) => c.status === 'active'));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [businessId]);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);

    window.addEventListener('online', up);
    window.addEventListener('offline', down);

    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  // Branch switch with a non-empty cart → force an explicit safe action.
  useEffect(() => {
    if (prevBranch.current !== branchId) {
      prevBranch.current = branchId;
      if (cart.length > 0) setBranchGuard(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId]);

  const profileForBusiness = profiles.find((p) => p.businessId === businessId) ?? null;

  // Keep the active branch valid for the active business. Switching business
  // resets activeBranchId to null (and a restored selection can point at an
  // inactive branch) — resolve to the first active branch so the till does
  // not dead-end on the context gate.
  useEffect(() => {
    if (!businessId || !profileForBusiness) return;
    const valid = profileForBusiness.branches.some((b) => b.branchId === branchId);
    if (!valid && profileForBusiness.branches.length > 0) {
      setActiveBranch(profileForBusiness.branches[0]!.branchId);
    }
  }, [businessId, branchId, profileForBusiness, setActiveBranch]);

  const branchName =
    profileForBusiness?.branches.find((b) => b.branchId === branchId)?.branchName ??
    profileForBusiness?.branchName ??
    '';

  // Only businesses the session actually has a membership for are
  // switchable — the same filter the management BusinessContextSwitcher uses.
  const memberIds = new Set(session.memberships.map((m) => m.businessId));
  const memberProfiles = profiles.filter((p) => memberIds.has(p.businessId));

  // Automatic register management: entering POS resumes the cashier's open
  // session or auto-opens one from branch config. Runs once per
  // business/branch/cashier — an explicit close or handover leaves the gate
  // up until the cashier chooses to open again (never auto-reopens).
  const ensureSession = useCallback(async () => {
    if (!businessId || !branchId || !ctx.canSell) {
      setRegisterSession(null);
      setSessionStatus('ready');
      setSessionError('');
      return;
    }
    setSessionStatus('loading');
    setSessionError('');
    try {
      const s = await service.ensureSession(businessId, branchId);
      setRegisterSession(s);
      setSessionStatus('ready');
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setRegisterSession(null);
      setSessionError(msg);
      setSessionStatus(/in use|handover|another cashier/i.test(msg) ? 'conflict' : 'error');
    }
  }, [service, businessId, branchId, ctx.canSell]);

  const ensureRanFor = useRef('');
  useEffect(() => {
    if (!businessId || !branchId) return;
    const key = `${businessId}|${branchId}|${session.user?.id ?? ''}`;
    if (ensureRanFor.current === key) return;
    ensureRanFor.current = key;
    void ensureSession();
  }, [businessId, branchId, session.user?.id, ensureSession]);

  /** Quietly re-fetch the caller's open session (post movement/checkout). */
  const refreshSessionQuietly = useCallback(async () => {
    if (!businessId || !branchId) return;
    try {
      setRegisterSession(await service.getOpenSession(businessId, branchId));
    } catch {
      /* keep the last known session */
    }
  }, [service, businessId, branchId]);

  const filtered = useMemo(() => {
    const items = sellable.data ?? [];
    const q = query.trim().toLowerCase();

    return items.filter((i) => {
      if (categoryId && i.categoryId !== categoryId) return false;
      if (!q) return true;

      return (
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        (i.variantSku ?? '').toLowerCase().includes(q) ||
        (i.variantName ?? '').toLowerCase().includes(q)
      );
    });
  }, [sellable.data, query, categoryId]);

  const addItem = useCallback((item: (typeof filtered)[number]) => {
    if (item.outOfStock) return;

    setCart((lines) => {
      const key = `${item.productId}|${item.variantId ?? ''}`;
      const existing = lines.find((l) => l.key === key);

      if (existing) {
        if (existing.qty >= item.available) return lines;

        return lines.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
      }

      return [
        ...lines,
        {
          key,
          productId: item.productId,
          variantId: item.variantId,
          name: item.name,
          variantName: item.variantName,
          sku: item.variantSku ?? item.sku,
          price: item.price,
          qty: 1,
          available: item.available,
        },
      ];
    });
  }, []);

  const changeQty = useCallback((key: string, delta: number) => {
    setCart((lines) =>
      lines
        .map((l) => {
          if (l.key !== key) return l;

          const next = l.qty + delta;

          return {
            ...l,
            qty: Math.max(0, Math.min(next, l.available)),
          };
        })
        .filter((l) => l.qty > 0),
    );
  }, []);

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, l) => s + l.price * l.qty, 0);
    const { tax, total } = computeSaleTotals(subtotal);

    return { subtotal, tax, total };
  }, [cart]);

  const itemCount = cart.reduce((n, l) => n + l.qty, 0);
  const pendingCount = pending.data?.length ?? 0;
  const hasSession = registerSession !== null;

  const staleHours = registerConfig.data?.staleHours ?? 24;
  const sessionAgeHours = registerSession?.openedAt
    ? (Date.now() - new Date(registerSession.openedAt).getTime()) / 3_600_000
    : 0;
  const isStale = hasSession && sessionAgeHours > staleHours;

  const refreshAll = useCallback(() => {
    sellable.refresh();
    void refreshSessionQuietly();
    pending.refresh();
  }, [sellable, pending, refreshSessionQuietly]);

  const handleCheckout = async (input: {
    method: 'cash' | 'card';
    amountTendered?: number;
    discount?: number;
    payments?: { method: 'cash' | 'card'; amount?: number; amountTendered?: number }[];
  }) => {
    if (!businessId || !branchId) return;

    try {
      const result = await service.checkout(businessId, {
        branchId,
        registerSessionId: registerSession?.id,
        lines: cart.map((l) => ({
          productId: l.productId,
          variantId: l.variantId,
          qty: l.qty,
        })),
        payment: {
          method: input.payments?.some((p) => p.method === 'cash') ? 'cash' : input.method,
          amountTendered: input.amountTendered,
          discount: input.discount,
        },
        payments: input.payments,
      });

      setCart([]);
      setCheckoutOpen(false);
      setReceiptSale(result.sale);
      refreshAll();

      if (result.queuedOffline) {
        toast(t('pos.queuedOffline'), 'info');
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : t('pos.checkoutFailed'), 'error');
    }
  };

  const handleCloseRegister = async () => {
    if (!businessId || !registerSession) return;

    try {
      await service.closeSession(businessId, registerSession.id, {
        actualCash: Number(closingCash) || 0,
        notes: closingNotes.trim() || undefined,
      });

      setCloseOpen(false);
      setClosingCash('');
      setClosingNotes('');
      setRegisterSession(null);
      setSessionStatus('ready');
      sellable.refresh();
      pending.refresh();
      toast(t('pos.registerClosed'), 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : t('pos.registerCloseFailed'), 'error');
    }
  };

  const handleHandover = async () => {
    if (!businessId || !registerSession || !handoverCashier) return;

    try {
      await service.handoverSession(businessId, registerSession.id, {
        toMembershipId: handoverCashier,
        actualCash: Number(handoverCash) || 0,
        notes: handoverNotes.trim() || undefined,
      });

      setHandoverOpen(false);
      setHandoverCashier('');
      setHandoverCash('');
      setHandoverNotes('');
      setRegisterSession(null);
      setSessionStatus('ready');
      toast(t('pos.handoverDone'), 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : t('pos.handoverFailed'), 'error');
    }
  };

  const handleMovement = async () => {
    if (!businessId || !registerSession) return;
    const amount = Number(movementAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast(t('pos.movementInvalid'), 'error');
      return;
    }

    try {
      await service.recordMovement(businessId, registerSession.id, {
        type: movementType,
        amount,
        reason: movementReason.trim() || undefined,
      });

      setMovementOpen(false);
      setMovementAmount('');
      setMovementReason('');
      await refreshSessionQuietly();
      toast(t('pos.movementDone'), 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : t('pos.movementFailed'), 'error');
    }
  };

  const handleSync = async () => {
    try {
      const result = await service.syncPending();

      pending.refresh();
      sellable.refresh();

      toast(
        t('pos.syncDone', {
          synced: result.synced,
          rejected: result.rejected,
          remaining: result.remaining,
        }),
        result.rejected > 0 ? 'info' : 'success',
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : t('pos.syncFailed'), 'error');
    }
  };

  const missingContext = !businessId || !branchId;

  return (
    <div className="pos-shell">
      <header className="pos-header" data-tour="pos-topbar">
        <div className="pos-header__brand">
          <span className="pos-header__logo" aria-hidden="true">
            AR
          </span>

          <div>
            <strong>{profile?.data?.businessName ?? t('app.name')}</strong>
            <small>
              {branchName || t('pos.noBusiness')}
              {profile?.data?.businessName ? ` · ${profile.data.businessName}` : ''}
            </small>
          </div>
        </div>

        <div className="pos-header__context">
          {profilesStatus === 'loading' ? (
            <span className="muted" role="status">
              {t('purchasing.common.loading')}
            </span>
          ) : profilesStatus === 'error' ? (
            <span className="pos-context__error" role="alert">
              {t('purchasing.common.error')}{' '}
              <button
                type="button"
                className="pos-qty"
                onClick={() => setProfilesReload((n) => n + 1)}
              >
                {t('pos.retry')}
              </button>
            </span>
          ) : (
            <>
              <select
                className="pos-context__select"
                aria-label={t('pos.selectBusiness')}
                value={businessId ?? ''}
                onChange={(e) => {
                  setActiveBusiness(e.target.value || null);
                  setCart([]);
                }}
              >
                <option value="">{t('pos.selectBusiness')}</option>
                {memberProfiles.map((p) => (
                  <option key={p.businessId} value={p.businessId}>
                    {p.businessName}
                  </option>
                ))}
              </select>

              <select
                className="pos-context__select"
                aria-label={t('pos.selectBranch')}
                value={branchId ?? ''}
                disabled={!businessId}
                onChange={(e) => setActiveBranch(e.target.value || null)}
              >
                <option value="">{t('pos.selectBranch')}</option>
                {(profileForBusiness?.branches ?? []).map((b) => (
                  <option key={b.branchId} value={b.branchId}>
                    {b.branchName}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <div className="pos-header__tools">
          {pendingCount > 0 ? (
            <Badge tone="warning">{t('pos.pendingCount', { count: pendingCount })}</Badge>
          ) : null}

          <Badge tone={online ? 'success' : 'danger'}>
            {online ? t('pos.online') : t('pos.offline')}
          </Badge>

          <ThemeToggle onDark />

          <LanguageSwitcher />

          <button
            type="button"
            className="help-trigger"
            aria-label={t('help.center.open')}
            title={t('help.center.open')}
            onClick={() => openHelpCenter()}
          >
            ?
          </button>

          {session.status === 'authenticated' ? (
            <button type="button" className="pos-header__user" onClick={signOut}>
              {session.user?.displayName ?? t('shell.user')}
            </button>
          ) : null}
        </div>
      </header>

      {missingContext ? (
        <div className="pos-gate">
          {profilesStatus === 'loading' ? (
            <p className="muted" role="status">
              {t('purchasing.common.loading')}
            </p>
          ) : profilesStatus === 'error' ? (
            <Alert tone="danger">
              {t('purchasing.common.error')}{' '}
              <button
                type="button"
                className="pos-qty"
                onClick={() => setProfilesReload((n) => n + 1)}
              >
                {t('pos.retry')}
              </button>
            </Alert>
          ) : (
            <Alert tone="info">{t('pos.selectContext')}</Alert>
          )}
        </div>
      ) : sessionStatus === 'loading' ? (
        <div className="pos-gate">
          <div className="pos-gate__card">
            <p className="muted" role="status">
              {t('pos.registerOpening')}
            </p>
          </div>
        </div>
      ) : !hasSession ? (
        <div className="pos-gate">
          <div className="pos-gate__card">
            <h2>
              {sessionStatus === 'conflict' ? t('pos.registerInUse') : t('pos.registerRequired')}
            </h2>
            <p className="muted">
              {sessionStatus === 'conflict'
                ? t('pos.registerInUseHint')
                : sessionError || t('pos.registerRequiredHint')}
            </p>

            {ctx.canSell ? (
              <Button data-tour="pos-open-register" onClick={() => void ensureSession()}>
                {t('pos.openRegister')}
              </Button>
            ) : (
              <p className="muted">{t('pos.noTillAccess')}</p>
            )}
          </div>
        </div>
      ) : (
        <div className="pos-body">
          <section
            className="pos-products pos-panel"
            aria-label={t('pos.products')}
            data-tour="pos-catalog"
          >
            <div className="pos-products__bar">
              <span className="pos-toolbar__icon" aria-hidden="true">
                <Search width={18} height={18} strokeWidth={2} />
              </span>

              <input
                type="search"
                className="pos-search"
                data-tour="pos-search"
                placeholder={t('pos.search')}
                aria-label={t('pos.search')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />

              {categories.length > 1 ? (
                <select
                  className="pos-context__select"
                  aria-label={t('pos.category')}
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  <option value="">{t('pos.allCategories')}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            {categories.length > 1 ? (
              <div className="pos-categories" role="tablist" aria-label={t('pos.category')}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={categoryId === ''}
                  className={`pos-cat-chip${categoryId === '' ? ' pos-cat-chip--active' : ''}`}
                  onClick={() => setCategoryId('')}
                >
                  {t('pos.allCategories')}
                </button>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={categoryId === c.id}
                    className={`pos-cat-chip${categoryId === c.id ? ' pos-cat-chip--active' : ''}`}
                    onClick={() => setCategoryId(c.id)}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            ) : null}

            {sellable.status === 'loading' || sellable.status === 'idle' ? (
              <div className="pos-grid">
                {Array.from({ length: 8 }, (_, i) => (
                  <Skeleton key={i} height="74px" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <p className="pos-empty">{t('pos.noResults')}</p>
            ) : (
              <ul className="pos-grid">
                {filtered.map((item) => {
                  const key = `${item.productId}|${item.variantId ?? ''}`;
                  const inCart = cart.find((l) => l.key === key)?.qty ?? 0;

                  return (
                    <li key={key}>
                      <button
                        type="button"
                        className={`pos-card${inCart > 0 ? ' pos-card--in-cart' : ''}`}
                        disabled={item.outOfStock}
                        onClick={() => addItem(item)}
                      >
                        <span className="pos-card__thumb" aria-hidden="true">
                          {item.name.trim().slice(0, 2).toUpperCase()}
                        </span>

                        <span className="pos-card__body">
                          <span className="pos-card__name">
                            {item.name}
                            {item.variantName ? ` — ${item.variantName}` : ''}
                          </span>
                          <span className="pos-card__meta">
                            {item.variantSku ?? item.sku}
                            {inCart > 0 ? ` · ${t('pos.inCart', { qty: inCart })}` : ''}
                          </span>
                        </span>

                        <span className="pos-card__aside">
                          <span className="pos-card__price">{formatETB(item.price)}</span>
                          {item.outOfStock ? (
                            <Badge tone="danger">{t('pos.outOfStock')}</Badge>
                          ) : item.lowStock ? (
                            <Badge tone="warning">{t('pos.lowStock')}</Badge>
                          ) : (
                            <Badge tone="success">
                              {t('pos.stockCount', {
                                count: item.available,
                              })}
                            </Badge>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <aside className="pos-cart" aria-label={t('pos.cart')} data-tour="pos-cart">
            <header className="pos-cart__head">
              <h2 className="pos-cart__title">
                <ShoppingCart width={18} height={18} strokeWidth={2} aria-hidden="true" />
                <span>{t('pos.cart')}</span>
                <span className="pos-cart__count">{itemCount}</span>
              </h2>

              {cart.length > 0 ? (
                <button
                  type="button"
                  className="pos-cart__clear"
                  onClick={() => {
                    if (window.confirm(t('pos.clearCartConfirm'))) {
                      setCart([]);
                    }
                  }}
                >
                  <Trash2 width={14} height={14} strokeWidth={1.9} aria-hidden="true" />
                  <span>{t('pos.clearCart')}</span>
                </button>
              ) : null}
            </header>

            {registerSession || ctx.canSell || pendingCount > 0 ? (
              <div className="pos-cart__ops" data-tour="pos-register">
                {registerSession ? (
                  <p className="pos-session muted">
                    <strong>{registerSession.registerName}</strong> ·{' '}
                    {t('pos.openedBy', {
                      name: registerSession.openedByName,
                    })}
                    {registerSession.expectedCash !== undefined
                      ? ` · ${t('pos.expectedCash')}: ${formatETB(registerSession.expectedCash)}`
                      : ''}
                  </p>
                ) : null}

                {isStale ? (
                  <Badge tone="warning">
                    {t('pos.staleSession', { hours: Math.floor(sessionAgeHours) })}
                  </Badge>
                ) : null}

                <div className="pos-cart__session">
                  {ctx.canSell ? (
                    <>
                      <Button
                        variant="secondary"
                        className="btn--sm"
                        onClick={() => setMovementOpen(true)}
                      >
                        {t('pos.cashInOut')}
                      </Button>

                      <Button
                        variant="secondary"
                        className="btn--sm"
                        onClick={() => setHandoverOpen(true)}
                      >
                        {t('pos.handover')}
                      </Button>

                      <Button
                        variant="ghost"
                        className="btn--sm"
                        onClick={() => setCloseOpen(true)}
                      >
                        {t('pos.closeRegister')}
                      </Button>
                    </>
                  ) : null}

                  {pendingCount > 0 ? (
                    <Button
                      variant="secondary"
                      className="btn--sm"
                      data-tour="pos-sync"
                      onClick={() => void handleSync()}
                    >
                      {t('pos.syncNow')}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="pos-cart__scroll">
              {cart.length === 0 ? (
                <div className="pos-empty pos-cart__empty">
                  <ShoppingCart width={32} height={32} strokeWidth={1.5} aria-hidden="true" />
                  <p>{t('pos.cartEmpty')}</p>
                </div>
              ) : (
                <ul className="pos-cart__lines">
                  {cart.map((line) => (
                    <li key={line.key} className="pos-line">
                      <div className="pos-line__info">
                        <span className="pos-line__name">
                          {line.name}
                          {line.variantName ? ` — ${line.variantName}` : ''}
                        </span>
                        <span className="pos-line__price">{formatETB(line.price)}</span>
                      </div>

                      <div className="pos-line__controls" data-tour="pos-qty">
                        <button
                          type="button"
                          className="pos-qty"
                          aria-label={t('pos.decrease')}
                          onClick={() => changeQty(line.key, -1)}
                        >
                          <Minus width={14} height={14} strokeWidth={2.2} aria-hidden="true" />
                        </button>

                        <span className="pos-line__qty">{line.qty}</span>

                        <button
                          type="button"
                          className="pos-qty"
                          aria-label={t('pos.increase')}
                          disabled={line.qty >= line.available}
                          onClick={() => changeQty(line.key, 1)}
                        >
                          <Plus width={14} height={14} strokeWidth={2.2} aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          className="pos-line__remove"
                          aria-label={t('pos.remove')}
                          onClick={() =>
                            setCart((lines) => lines.filter((l) => l.key !== line.key))
                          }
                        >
                          <X width={15} height={15} strokeWidth={2} aria-hidden="true" />
                        </button>
                      </div>

                      <span className="pos-line__total">{formatETB(line.price * line.qty)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <footer className="pos-cart__footer">
              <div className="pos-totals">
                <div className="pos-totals__row">
                  <span>{t('pos.subtotal')}</span>
                  <span>{formatETB(totals.subtotal)}</span>
                </div>

                <div className="pos-totals__row">
                  <span>{t('pos.tax')}</span>
                  <span>{formatETB(totals.tax)}</span>
                </div>

                <div className="pos-totals__row pos-totals__row--total">
                  <span>{t('pos.total')}</span>
                  <span>{formatETB(totals.total)}</span>
                </div>
              </div>

              <Button
                variant="primary"
                className="pos-charge"
                data-tour="pos-charge"
                disabled={cart.length === 0 || !ctx.canSell}
                onClick={() => setCheckoutOpen(true)}
              >
                {t('pos.charge', {
                  amount: formatETB(totals.total),
                })}
              </Button>

              {!ctx.canSell ? <p className="pos-empty">{t('pos.noTillAccess')}</p> : null}
            </footer>
          </aside>
        </div>
      )}

      {/* Checkout dialog — payment method, tendered amount, change. */}
      <CheckoutDialog
        open={checkoutOpen}
        subtotal={totals.subtotal}
        online={online}
        onClose={() => setCheckoutOpen(false)}
        onConfirm={(input) => void handleCheckout(input)}
      />

      {/* Receipt after a completed (or queued-offline) sale. */}
      <ReceiptDialog
        sale={receiptSale}
        businessName={profile?.data?.businessName ?? ''}
        branchName={branchName}
        cashierName={ctx.actorName}
        phone={profile?.data?.contactPhone}
        email={profile?.data?.contactEmail}
        onClose={() => setReceiptSale(null)}
      />

      {/* Close register dialog — physical count vs server-expected cash. */}
      <Dialog
        open={closeOpen}
        size="sm"
        onClose={() => setCloseOpen(false)}
        title={t('pos.closeRegister')}
        description={`${registerSession?.registerName ?? ''} · ${t('pos.expectedCashHint')}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCloseOpen(false)}>
              {t('inventory.common.cancel')}
            </Button>
            <Button onClick={() => void handleCloseRegister()}>{t('pos.closeRegister')}</Button>
          </>
        }
      >
        <form
          className="ui-form"
          onSubmit={(e) => {
            e.preventDefault();
            void handleCloseRegister();
          }}
        >
          {registerSession?.expectedCash !== undefined ? (
            <p className="pos-totals__row">
              <span>{t('pos.expectedCash')}</span>
              <strong>{formatETB(registerSession.expectedCash)}</strong>
            </p>
          ) : null}

          <label className="field">
            <span className="field__label">
              {t('pos.actualCash')}
              <ContextualHelp termId="closingCash" />
            </span>
            <input
              className="field__input"
              type="number"
              min={0}
              step={0.01}
              value={closingCash}
              onChange={(e) => setClosingCash(e.target.value)}
            />
          </label>

          {(() => {
            const actual = Number(closingCash);
            if (
              registerSession?.expectedCash === undefined ||
              !Number.isFinite(actual) ||
              closingCash === ''
            ) {
              return null;
            }
            const diff = Math.round((actual - registerSession.expectedCash) * 100) / 100;
            const threshold = registerConfig.data?.varianceReviewThreshold ?? 100;
            return (
              <>
                <p className="pos-totals__row">
                  <span>{t('pos.difference')}</span>
                  <strong>{formatETB(diff)}</strong>
                </p>
                {Math.abs(diff) > threshold ? (
                  <Alert tone="warning">{t('pos.requiresReview')}</Alert>
                ) : null}
              </>
            );
          })()}

          <label className="field">
            <span className="field__label">{t('pos.closingNotes')}</span>
            <input
              className="field__input"
              type="text"
              maxLength={300}
              value={closingNotes}
              onChange={(e) => setClosingNotes(e.target.value)}
              placeholder={t('pos.closingNotesHint')}
            />
          </label>
        </form>
      </Dialog>

      {/* Cash in/out — manual drawer movements against the open session. */}
      <Dialog
        open={movementOpen}
        size="sm"
        onClose={() => setMovementOpen(false)}
        title={t('pos.cashInOut')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setMovementOpen(false)}>
              {t('inventory.common.cancel')}
            </Button>
            <Button onClick={() => void handleMovement()}>{t('pos.recordMovement')}</Button>
          </>
        }
      >
        <form
          className="ui-form"
          onSubmit={(e) => {
            e.preventDefault();
            void handleMovement();
          }}
        >
          <div className="pos-pay" role="group" aria-label={t('pos.movementType')}>
            <button
              type="button"
              className="pos-pay__option"
              data-active={movementType === 'CASH_IN' || undefined}
              onClick={() => setMovementType('CASH_IN')}
            >
              {t('pos.cashIn')}
            </button>
            <button
              type="button"
              className="pos-pay__option"
              data-active={movementType === 'CASH_OUT' || undefined}
              onClick={() => setMovementType('CASH_OUT')}
            >
              {t('pos.cashOut')}
            </button>
          </div>

          <label className="field">
            <span className="field__label">{t('pos.movementAmount')}</span>
            <input
              className="field__input"
              type="number"
              min={0}
              step={0.01}
              value={movementAmount}
              onChange={(e) => setMovementAmount(e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field__label">{t('pos.movementReason')}</span>
            <input
              className="field__input"
              type="text"
              maxLength={200}
              value={movementReason}
              onChange={(e) => setMovementReason(e.target.value)}
            />
          </label>
        </form>
      </Dialog>

      {/* Handover — physical count, close, transfer to another cashier. */}
      <Dialog
        open={handoverOpen}
        size="sm"
        onClose={() => setHandoverOpen(false)}
        title={t('pos.handoverTitle')}
        description={t('pos.handoverHint')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setHandoverOpen(false)}>
              {t('inventory.common.cancel')}
            </Button>
            <Button onClick={() => void handleHandover()} disabled={!handoverCashier}>
              {t('pos.handoverConfirm')}
            </Button>
          </>
        }
      >
        <form
          className="ui-form"
          onSubmit={(e) => {
            e.preventDefault();
            void handleHandover();
          }}
        >
          {registerSession?.expectedCash !== undefined ? (
            <p className="pos-totals__row">
              <span>{t('pos.expectedCash')}</span>
              <strong>{formatETB(registerSession.expectedCash)}</strong>
            </p>
          ) : null}

          <label className="field">
            <span className="field__label">{t('pos.handoverTo')}</span>
            <select
              className="field__input"
              value={handoverCashier}
              onChange={(e) => setHandoverCashier(e.target.value)}
            >
              <option value="">{t('pos.selectCashier')}</option>
              {(registerCashiers.data ?? [])
                .filter((c) => c.membershipId !== registerSession?.openedBy)
                .map((c) => (
                  <option key={c.membershipId} value={c.membershipId}>
                    {c.displayName}
                  </option>
                ))}
            </select>
            {registerCashiers.data?.length === 0 ? (
              <small className="muted">{t('pos.noCashiers')}</small>
            ) : null}
          </label>

          <label className="field">
            <span className="field__label">{t('pos.actualCash')}</span>
            <input
              className="field__input"
              type="number"
              min={0}
              step={0.01}
              value={handoverCash}
              onChange={(e) => setHandoverCash(e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field__label">{t('pos.closingNotes')}</span>
            <input
              className="field__input"
              type="text"
              maxLength={300}
              value={handoverNotes}
              onChange={(e) => setHandoverNotes(e.target.value)}
            />
          </label>
        </form>
      </Dialog>

      {/* Branch-change guard: cart must be explicitly cleared. */}
      <Dialog
        open={branchGuard}
        size="sm"
        onClose={() => setBranchGuard(false)}
        title={t('pos.branchChanged')}
        footer={
          <Button
            variant="primary"
            onClick={() => {
              setCart([]);
              setBranchGuard(false);
            }}
          >
            {t('pos.clearCart')}
          </Button>
        }
      >
        <p style={{ margin: 0 }}>{t('pos.branchChangedHint')}</p>
      </Dialog>

      <HelpOverlays />
    </div>
  );
}

// -- Checkout dialog -----------------------------------------------------------

function CheckoutDialog({
  open,
  subtotal,
  online,
  onClose,
  onConfirm,
}: {
  open: boolean;
  subtotal: number;
  online: boolean;
  onClose: () => void;
  onConfirm: (input: {
    method: 'cash' | 'card';
    amountTendered?: number;
    discount?: number;
    payments?: { method: 'cash' | 'card'; amount?: number; amountTendered?: number }[];
  }) => void;
}) {
  const { t } = useTranslation();
  const [method, setMethod] = useState<'cash' | 'card' | 'split'>('cash');
  const [tendered, setTendered] = useState('');
  const [discount, setDiscount] = useState('');
  const [cashPart, setCashPart] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ tendered?: string; discount?: string; cashPart?: string }>(
    {},
  );

  const tenderedNum = Number(tendered);
  const discountNum = Number(discount);
  const discountedTotal = computeSaleTotals(subtotal, Math.max(0, discountNum)).total;
  const cashPartNum = Number(cashPart);
  const cardPartNum =
    method === 'split' && Number.isFinite(cashPartNum)
      ? Math.round((discountedTotal - cashPartNum) * 100) / 100
      : 0;

  const change =
    (method === 'cash' || method === 'split') && Number.isFinite(tenderedNum)
      ? Math.round((tenderedNum - (method === 'split' ? cashPartNum : discountedTotal)) * 100) / 100
      : null;

  const splitValid =
    method !== 'split' ||
    (Number.isFinite(cashPartNum) &&
      cashPartNum > 0 &&
      cashPartNum < discountedTotal &&
      cardPartNum > 0);

  const insufficient =
    (method === 'cash' && (!Number.isFinite(tenderedNum) || tenderedNum < discountedTotal)) ||
    (method === 'split' &&
      (!splitValid || !Number.isFinite(tenderedNum) || tenderedNum < cashPartNum));

  const validate = () => {
    const newErrors: { tendered?: string; discount?: string; cashPart?: string } = {};

    // Validate discount
    if (discount.trim()) {
      const discountError = validateNumber(discount, 0, subtotal, false);
      if (discountError) newErrors.discount = t(discountError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    }

    // Validate tendered for cash payments
    if (method === 'cash' || method === 'split') {
      if (tendered.trim()) {
        const tenderedError = validateNumber(tendered, discountedTotal, undefined, false);
        if (tenderedError) newErrors.tendered = t(tenderedError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
      } else {
        newErrors.tendered = t('validation.error.required');
      }
    }

    // Validate split payment cash part
    if (method === 'split') {
      if (cashPart.trim()) {
        const cashPartError = validateNumber(cashPart, 0, discountedTotal, false);
        if (cashPartError) newErrors.cashPart = t(cashPartError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
      } else {
        newErrors.cashPart = t('validation.error.required');
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const confirm = async () => {
    if (!validate()) return;

    setBusy(true);

    try {
      if (method === 'split') {
        onConfirm({
          method: 'cash',
          amountTendered: tenderedNum,
          discount: discountNum > 0 ? discountNum : undefined,
          payments: [
            { method: 'cash', amount: cashPartNum, amountTendered: tenderedNum },
            { method: 'card', amount: cardPartNum },
          ],
        });
      } else {
        onConfirm({
          method,
          amountTendered: method === 'cash' ? tenderedNum : undefined,
          discount: discountNum > 0 ? discountNum : undefined,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      size="sm"
      onClose={onClose}
      title={t('pos.checkoutTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('inventory.common.cancel')}
          </Button>
          <Button
            onClick={() => void confirm()}
            disabled={busy || insufficient || Object.values(errors).some((error) => Boolean(error))}
            loading={busy}
          >
            {t('pos.confirmPayment', {
              amount: formatETB(discountedTotal),
            })}
          </Button>
        </>
      }
    >
      <form
        className="ui-form"
        data-tour="pos-checkout-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && !insufficient) void confirm();
        }}
      >
        {!online ? <Alert tone="warning">{t('pos.willQueueOffline')}</Alert> : null}

        <div className="pos-pay" role="group" aria-label={t('pos.paymentMethod')}>
          <button
            type="button"
            className="pos-pay__option"
            data-active={method === 'cash' || undefined}
            onClick={() => setMethod('cash')}
          >
            {t('pos.cash')}
          </button>

          <button
            type="button"
            className="pos-pay__option"
            data-active={method === 'card' || undefined}
            onClick={() => setMethod('card')}
          >
            {t('pos.cardSimulated')}
          </button>

          <button
            type="button"
            className="pos-pay__option"
            data-active={method === 'split' || undefined}
            onClick={() => setMethod('split')}
          >
            {t('pos.split')}
          </button>
        </div>

        {method === 'card' ? <p className="muted">{t('pos.cardSimulatedHint')}</p> : null}
        {method === 'split' ? <p className="muted">{t('pos.splitHint')}</p> : null}

        <label className="field">
          <span className="field__label">{t('pos.discount')}</span>
          <input
            className="field__input"
            type="number"
            min={0}
            max={subtotal}
            step={0.01}
            value={discount}
            onChange={(e) => {
              setDiscount(e.target.value);
              setErrors((prev) => ({ ...prev, discount: undefined }));
            }}
          />
          {errors.discount ? (
            <p className="field__error" role="alert">
              {errors.discount}
            </p>
          ) : null}
        </label>

        {method === 'split' ? (
          <>
            <label className="field">
              <span className="field__label">{t('pos.cashPortion')}</span>
              <input
                className="field__input"
                type="number"
                min={0}
                max={discountedTotal}
                step={0.01}
                value={cashPart}
                onChange={(e) => {
                  setCashPart(e.target.value);
                  setErrors((prev) => ({ ...prev, cashPart: undefined }));
                }}
              />
              {errors.cashPart ? (
                <p className="field__error" role="alert">
                  {errors.cashPart}
                </p>
              ) : null}
            </label>

            <p className="pos-totals__row">
              <span>{t('pos.cardPortion')}</span>
              <strong>{Number.isFinite(cardPartNum) ? formatETB(cardPartNum) : '—'}</strong>
            </p>
          </>
        ) : null}

        {method === 'cash' || method === 'split' ? (
          <>
            <label className="field">
              <span className="field__label">{t('pos.amountTendered')}</span>
              <input
                className="field__input"
                type="number"
                min={0}
                step={0.01}
                value={tendered}
                onChange={(e) => {
                  setTendered(e.target.value);
                  setErrors((prev) => ({ ...prev, tendered: undefined }));
                }}
                placeholder={t('pos.amountTenderedHint')}
              />
              {errors.tendered ? (
                <p className="field__error" role="alert">
                  {errors.tendered}
                </p>
              ) : null}
            </label>

            <p className="pos-totals__row">
              <span>{t('pos.changeDue')}</span>
              <strong>{change !== null ? formatETB(Math.max(0, change)) : '—'}</strong>
            </p>

            {insufficient && (method === 'cash' || !splitValid) ? (
              <Alert tone="danger">
                {method === 'split' && !splitValid
                  ? t('pos.splitInvalid')
                  : t('pos.insufficientPayment')}
              </Alert>
            ) : null}
          </>
        ) : (
          <p className="pos-totals__row pos-totals__row--total">
            <span>{t('pos.total')}</span>
            <strong>{formatETB(discountedTotal)}</strong>
          </p>
        )}
      </form>
    </Dialog>
  );
}

// -- Receipt dialog ---------------------------------------------------------------

function ReceiptDialog({
  sale,
  businessName,
  branchName,
  cashierName,
  phone,
  email,
  onClose,
}: {
  sale: Sale | null;
  businessName: string;
  branchName: string;
  cashierName: string;
  phone?: string;
  email?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  if (!sale) return null;

  const pending = sale.syncStatus === 'pending_sync';

  return (
    <Dialog open onClose={onClose} title={t('pos.receipt')}>
      <div className="pos-receipt" id="pos-receipt" data-tour="pos-receipt">
        <div className="pos-receipt__head">
          <strong>{businessName || t('app.name')}</strong>
          <span>{branchName}</span>
          {phone ? <span>{phone}</span> : null}
          {email ? <span>{email}</span> : null}
        </div>

        <div className="pos-receipt__meta">
          <div>
            <span>{t('pos.receiptNo')}</span>
            <strong>{sale.receiptNo}</strong>
          </div>

          <div>
            <span>{t('pos.receiptDate')}</span>
            <strong>{new Date(sale.createdAt).toLocaleString()}</strong>
          </div>

          <div>
            <span>{t('pos.cashier')}</span>
            <strong>{sale.cashierName || cashierName}</strong>
          </div>

          {pending ? (
            <div>
              <Badge tone="warning">{t('pos.pendingSyncBadge')}</Badge>
            </div>
          ) : null}
        </div>

        <table className="pos-receipt__table">
          <thead>
            <tr>
              <th>{t('pos.item')}</th>
              <th>{t('pos.qtyShort')}</th>
              <th>{t('pos.unitPrice')}</th>
              <th>{t('pos.lineTotal')}</th>
            </tr>
          </thead>

          <tbody>
            {sale.items.map((item, i) => (
              <tr key={i}>
                <td>
                  {item.productName}
                  {item.variantName ? ` — ${item.variantName}` : ''}
                </td>
                <td>{item.qty}</td>
                <td>{formatETB(item.unitPrice)}</td>
                <td>{formatETB(item.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="pos-receipt__totals">
          <div>
            <span>{t('pos.subtotal')}</span>
            <span>{formatETB(sale.subtotal)}</span>
          </div>

          {sale.discount > 0 ? (
            <div>
              <span>{t('pos.discount')}</span>
              <span>-{formatETB(sale.discount)}</span>
            </div>
          ) : null}

          <div>
            <span>{t('pos.tax')}</span>
            <span>{formatETB(sale.tax)}</span>
          </div>

          <div className="pos-receipt__grand">
            <span>{t('pos.total')}</span>
            <strong>{formatETB(sale.total)}</strong>
          </div>

          <div>
            <span>{t('pos.paymentMethod')}</span>
            <span>
              {sale.payment.method === 'cash' ? t('pos.cash') : t('pos.card')}
              {sale.payment.cardReference ? ` (${sale.payment.cardReference})` : ''}
            </span>
          </div>

          {sale.payment.method === 'cash' ? (
            <>
              <div>
                <span>{t('pos.amountTendered')}</span>
                <span>{formatETB(sale.payment.amountTendered ?? 0)}</span>
              </div>

              <div>
                <span>{t('pos.changeDue')}</span>
                <span>{formatETB(sale.payment.changeGiven ?? 0)}</span>
              </div>
            </>
          ) : null}
        </div>

        <p className="pos-receipt__thanks">{t('pos.thankYou')}</p>
      </div>

      <div className="dialog__actions">
        <Button variant="secondary" onClick={() => window.print()}>
          {t('pos.print')}
        </Button>

        <Button onClick={onClose}>{t('pos.close')}</Button>
      </div>
    </Dialog>
  );
}
