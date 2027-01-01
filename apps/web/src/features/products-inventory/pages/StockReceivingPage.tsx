/**
 * Stock Receiving unified workspace — provides a receiving summary,
 * recent activity, and operational receiving form.
 */
import { useMemo } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Badge, Card, Table, TBody, TD, TH, THead, TR } from '../../../components/ui';
import { ReceivingPage } from '../../inventory/pages/ReceivingPage';
import { useInventoryService, useReceivingRecords } from '../../inventory/hooks/use-inventory';
import { useWorkspace } from '../../../app/contexts/workspace';
import type { ReceivingRecord } from '../../inventory/api/inventory.types';
import { Package, CheckCircle, Clock, PlusCircle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import '../products-inventory.css';

function ReceivingSummaryCard({
  label,
  value,
  icon: Icon,
  tone = 'default',
}: {
  label: string;
  value: number | string;
  icon: LucideIcon;
  tone?: 'default' | 'warning' | 'danger' | 'success';
}) {
  return (
    <div className={`inventory-summary-card inventory-summary-card--${tone}`}>
      <div className="inventory-summary-card__icon">
        <Icon />
      </div>
      <div className="inventory-summary-card__content">
        <div className="inventory-summary-card__value">{value}</div>
        <div className="inventory-summary-card__label">{label}</div>
      </div>
    </div>
  );
}

export function StockReceivingPage() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const { service } = useInventoryService();
  const businessId = workspace.activeBusinessId;
  const records = useReceivingRecords(service, businessId);

  const summary = useMemo(() => {
    const items = records.data ?? [];
    const pending = items.filter((r) => r.status === 'pending');
    const completed = items.filter((r) => r.status === 'completed');
    const totalQtyReceived = completed.reduce((sum, r) => {
      return sum + r.lines.reduce((lineSum, l) => lineSum + l.acceptedQty, 0);
    }, 0);

    return {
      totalRecords: items.length,
      pendingInspection: pending.length,
      completed: completed.length,
      totalQtyReceived,
    };
  }, [records.data]);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('inventory.receiving.title')}</h1>
          <p className="page-header__sub">{t('inventory.receiving.subtitle')}</p>
        </div>
      </header>

      {/* Receiving Summary KPIs */}
      <section className="inventory-summary-grid">
        <ReceivingSummaryCard
          label="Total Receiving Records"
          value={summary.totalRecords}
          icon={PlusCircle}
        />
        <ReceivingSummaryCard
          label="Pending Inspection"
          value={summary.pendingInspection}
          icon={Clock}
          tone={summary.pendingInspection > 0 ? 'warning' : 'default'}
        />
        <ReceivingSummaryCard
          label="Completed"
          value={summary.completed}
          icon={CheckCircle}
          tone="success"
        />
        <ReceivingSummaryCard
          label="Total Qty Received"
          value={summary.totalQtyReceived}
          icon={Package}
        />
      </section>

      {/* Recent Receiving Activity */}
      {records.data && records.data.length > 0 && (
        <section className="inventory-movements-section">
          <h2 className="inventory-section__title">Recent Receiving Activity</h2>
          <Card className="inventory-movements-card">
            <Table>
              <THead>
                <TR>
                  <TH>Reference</TH>
                  <TH>Branch</TH>
                  <TH>Lines</TH>
                  <TH>Status</TH>
                  <TH>Created</TH>
                </TR>
              </THead>
              <TBody>
                {records.data.slice(0, 5).map((r: ReceivingRecord) => (
                  <TR key={r.id}>
                    <TD>{r.reference ?? r.id}</TD>
                    <TD>{r.branchId}</TD>
                    <TD>{r.lines.length}</TD>
                    <TD>
                      <Badge
                        tone={
                          r.status === 'completed'
                            ? 'success'
                            : r.status === 'pending'
                              ? 'warning'
                              : 'info'
                        }
                      >
                        {r.status}
                      </Badge>
                    </TD>
                    <TD>{new Date(r.createdAt).toLocaleDateString()}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </section>
      )}

      {/* Full Receiving Page */}
      <ReceivingPage />
    </div>
  );
}
