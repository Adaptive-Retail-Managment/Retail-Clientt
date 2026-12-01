import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../lib/i18n/i18n';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';
import { Badge, Button, Skeleton } from '../../components/ui';
import { useSession } from '../../app/contexts/session';
import { useWorkspace } from '../../app/contexts/workspace';
import { defaultPosService, type PosProduct, type PosService } from './api/pos.service';
import { formatETB } from '../dashboard/lib/format';
import './pos.css';

interface CartLine {
  product: PosProduct;
  qty: number;
}

interface PosPageProps {
  service?: PosService;
}

/**
 * POS workspace foundation — dedicated full-screen till interface without
 * the management sidebar. Demo catalog + local cart state only; no real
 * transactions, payments, or stock mutations yet.
 */
export function PosPage({ service = defaultPosService }: PosPageProps) {
  const { t } = useTranslation();
  const { session, signOut } = useSession();
  const { workspace } = useWorkspace();
  const [products, setProducts] = useState<PosProduct[] | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [query, setQuery] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'card'>('cash');
  const [online, setOnline] = useState(() => navigator.onLine);
  const [lastAction, setLastAction] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void service.listProducts().then((list) => {
      if (!cancelled) setProducts(list);
    });
    return () => {
      cancelled = true;
    };
  }, [service]);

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!products) return [];
    if (!q) return products;
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q),
    );
  }, [products, query]);

  const totals = useMemo(() => {
    const subtotal = cart.reduce((sum, l) => sum + l.product.price * l.qty, 0);
    const tax = Math.round(subtotal * 0.15 * 100) / 100;
    return { subtotal, tax, total: subtotal + tax };
  }, [cart]);

  const addToCart = (product: PosProduct) => {
    setCart((lines) => {
      const existing = lines.find((l) => l.product.id === product.id);
      if (existing) {
        return lines.map((l) => (l.product.id === product.id ? { ...l, qty: l.qty + 1 } : l));
      }
      return [...lines, { product, qty: 1 }];
    });
    setLastAction(`${product.name} +1`);
  };

  const changeQty = (id: string, delta: number) => {
    setCart((lines) =>
      lines
        .map((l) => (l.product.id === id ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0),
    );
  };

  const itemCount = cart.reduce((n, l) => n + l.qty, 0);

  return (
    <div className="pos-shell">
      <header className="pos-header">
        <div className="pos-header__brand">
          <span className="pos-header__logo" aria-hidden="true">
            AR
          </span>
          <div>
            <strong>{t('app.name')}</strong>
            <small>{workspace.activeBusinessId ?? t('pos.noBusiness')}</small>
          </div>
        </div>
        <div className="pos-header__tools">
          <Badge tone={online ? 'success' : 'danger'}>
            {online ? t('pos.online') : t('pos.offline')}
          </Badge>
          <LanguageSwitcher />
          {session.status === 'authenticated' ? (
            <button type="button" className="pos-header__user" onClick={signOut}>
              {session.user?.displayName ?? t('shell.user')}
            </button>
          ) : null}
        </div>
      </header>

      <div className="pos-body">
        <section className="pos-products" aria-label={t('pos.products')}>
          <input
            type="search"
            className="pos-search"
            placeholder={t('pos.search')}
            aria-label={t('pos.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {products === null ? (
            <div className="pos-grid">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} height="120px" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="pos-empty">{t('pos.noResults')}</p>
          ) : (
            <ul className="pos-grid">
              {filtered.map((p) => (
                <li key={p.id}>
                  <button type="button" className="pos-card" onClick={() => addToCart(p)}>
                    <span className="pos-card__name">{p.name}</span>
                    <span className="pos-card__meta">{p.sku}</span>
                    <span className="pos-card__price">{formatETB(p.price)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="pos-cart" aria-label={t('pos.cart')}>
          <h2 className="pos-cart__title">
            {t('pos.cart')} <span className="pos-cart__count">{itemCount}</span>
          </h2>

          {cart.length === 0 ? (
            <p className="pos-empty">{t('pos.cartEmpty')}</p>
          ) : (
            <ul className="pos-cart__lines">
              {cart.map((line) => (
                <li key={line.product.id} className="pos-line">
                  <div className="pos-line__info">
                    <span className="pos-line__name">{line.product.name}</span>
                    <span className="pos-line__price">{formatETB(line.product.price)}</span>
                  </div>
                  <div className="pos-line__controls">
                    <button
                      type="button"
                      className="pos-qty"
                      aria-label={t('pos.decrease')}
                      onClick={() => changeQty(line.product.id, -1)}
                    >
                      −
                    </button>
                    <span className="pos-line__qty">{line.qty}</span>
                    <button
                      type="button"
                      className="pos-qty"
                      aria-label={t('pos.increase')}
                      onClick={() => changeQty(line.product.id, 1)}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      className="pos-line__remove"
                      onClick={() =>
                        setCart((lines) => lines.filter((l) => l.product.id !== line.product.id))
                      }
                    >
                      ×
                    </button>
                  </div>
                  <span className="pos-line__total">
                    {formatETB(line.product.price * line.qty)}
                  </span>
                </li>
              ))}
            </ul>
          )}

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

          <div className="pos-pay" role="group" aria-label={t('pos.paymentMethod')}>
            <button
              type="button"
              className="pos-pay__option"
              data-active={payMethod === 'cash' || undefined}
              onClick={() => setPayMethod('cash')}
            >
              {t('pos.cash')}
            </button>
            <button
              type="button"
              className="pos-pay__option"
              data-active={payMethod === 'card' || undefined}
              onClick={() => setPayMethod('card')}
            >
              {t('pos.card')}
            </button>
          </div>

          <Button
            variant="primary"
            className="pos-charge"
            disabled={cart.length === 0}
            onClick={() => setLastAction(t('pos.demoNotice'))}
          >
            {t('pos.charge', { amount: formatETB(totals.total) })}
          </Button>

          {lastAction ? (
            <p className="pos-status" role="status">
              {lastAction}
            </p>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
