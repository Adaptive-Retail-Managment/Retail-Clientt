import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  Spinner,
  Table,
  TBody,
  TD,
  TextField,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { apiRequestOrThrow } from '../../../lib/api-client';
import { getServiceMode } from '../../../lib/service-mode';
import {
  downloadImportTemplate,
  executeImport,
  parseImportFile,
  postOpeningStock,
  validateImport,
  type ImportExecuteResult,
  type ImportField,
  type ImportParseResult,
  type ImportRowResult,
  type ImportValidatePayload,
  type ImportValidateResult,
  type OpeningStockResult,
} from '../api/product-import';
import { ContextualHelp } from '../../help/components/ContextualHelp';
import '../catalog.css';

type Stage = 'upload' | 'mapping' | 'validation' | 'preview' | 'importing' | 'done';

const MAX_PREVIEW_ROWS = 200;

interface BranchRef {
  id: string;
  name: string;
  code: string;
}

interface ProductImportPageProps {
  /** Dialog-embedded mode: no page header; close/back go through onClose. */
  embedded?: boolean;
  onClose?: () => void;
}

/**
 * Guided product-import wizard — upload → map → validate/preview → import →
 * optional opening stock. API mode only: the importer is a server pipeline,
 * so demo mode never reaches this page (route + button are gated).
 */
export function ProductImportPage({ embedded = false, onClose }: ProductImportPageProps = {}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { workspace } = useWorkspace();
  const { can } = useActivePermissions();
  const { push } = useToast();
  const businessId = workspace.activeBusinessId;
  const fileInput = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<Stage>('upload');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Parsed file state. The File itself is kept in state because the file
  // input unmounts once we leave the upload stage — sheet switching needs it.
  const [file, setFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<ImportParseResult | null>(null);
  const [sheetName, setSheetName] = useState<string | undefined>(undefined);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<(string | null)[]>([]);
  const [excludedRows, setExcludedRows] = useState<Set<number>>(new Set());

  // Validation / execution.
  const [validation, setValidation] = useState<ImportValidateResult | null>(null);
  const [execResult, setExecResult] = useState<ImportExecuteResult | null>(null);
  const [editRow, setEditRow] = useState<ImportRowResult | null>(null);

  // Opening-stock step.
  const [branches, setBranches] = useState<BranchRef[]>([]);
  const [stockBranch, setStockBranch] = useState('');
  const [stockLines, setStockLines] = useState<{ sku: string; quantity: string }[]>([]);
  const [stockResult, setStockResult] = useState<OpeningStockResult | null>(null);
  const [stockBusy, setStockBusy] = useState(false);
  // One idempotency key per import session — retries of the same batch must
  // reuse it or the ledger would post the stock twice.
  const [stockKey, setStockKey] = useState('');

  const canManage = can('catalog.manage');
  const isApi = getServiceMode() === 'api';
  const handleClose = onClose ?? (() => navigate('/app/products-inventory/catalogue'));

  const buildPayload = useCallback(
    (excluded: Set<number>, rowsOverride?: string[][]): ImportValidatePayload | null => {
      if (!parsed) return null;
      return {
        sheetName: parsed.sheetName,
        columns: parsed.suggestions.map((s) => ({
          index: s.index,
          header: s.header,
          samples: s.samples,
        })),
        rows: rowsOverride ?? rows,
        mapping,
        excludedRows: [...excluded],
      };
    },
    [parsed, rows, mapping],
  );

  const payload = useMemo(() => buildPayload(excludedRows), [buildPayload, excludedRows]);

  // ---------------------------------------------------------------- upload

  const runParse = useCallback(
    async (file: File, sheet?: string) => {
      if (!businessId) return;
      setBusy(true);
      setError(null);
      try {
        const result = await parseImportFile(businessId, file, sheet);
        setFile(file);
        setParsed(result);
        setFileName(file.name);
        setSheetName(result.sheetName);
        setRows(result.rows);
        setMapping(result.suggestions.map((s) => s.suggestion.field));
        setExcludedRows(new Set());
        setValidation(null);
        setExecResult(null);
        setStage('mapping');
      } catch (e) {
        setError(e instanceof Error ? e.message : t('import.error.parse'));
      } finally {
        setBusy(false);
      }
    },
    [businessId, t],
  );

  const onFile = (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx')) {
      setError(t('import.error.format'));
      return;
    }
    void runParse(file);
  };

  const reparseSheet = (name: string) => {
    if (!file) return;
    void runParse(file, name);
  };

  const downloadTemplate = async (format: 'csv' | 'xlsx') => {
    if (!businessId) return;
    try {
      const { blob, fileName: name } = await downloadImportTemplate(businessId, format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      push(t('import.error.template'), 'error');
    }
  };

  // ------------------------------------------------------------- validate

  const runValidate = useCallback(async () => {
    if (!businessId || !payload) return;
    setBusy(true);
    setError(null);
    try {
      const result = await validateImport(businessId, payload);
      setValidation(result);
      setStage('validation');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('import.error.validate'));
      setStage('mapping');
    } finally {
      setBusy(false);
    }
  }, [businessId, payload, t]);

  /** Re-validate in place (stays on the preview stage) after exclusions. */
  const revalidate = useCallback(
    async (excluded: Set<number>, rowsOverride?: string[][]) => {
      if (!businessId) return;
      const p = buildPayload(excluded, rowsOverride);
      if (!p) return;
      setBusy(true);
      setError(null);
      try {
        setValidation(await validateImport(businessId, p));
      } catch (e) {
        setError(e instanceof Error ? e.message : t('import.error.validate'));
      } finally {
        setBusy(false);
      }
    },
    [businessId, buildPayload, t],
  );

  const toggleExclude = (rowNumber: number) => {
    const next = new Set(excludedRows);
    if (next.has(rowNumber)) next.delete(rowNumber);
    else next.add(rowNumber);
    setExcludedRows(next);
    if (stage === 'preview') void revalidate(next);
  };

  // ---------------------------------------------------------------- execute

  const executingRef = useRef(false);
  const runExecute = async () => {
    if (executingRef.current || !businessId || !payload) return;
    executingRef.current = true;
    setStage('importing');
    setError(null);
    try {
      const result = await executeImport(businessId, {
        ...payload,
        idempotencyKey: crypto.randomUUID(),
      });
      setExecResult(result);
      setStage('done');
      openStockStep();
      push(t('import.toast.done', { count: result.summary.created }), 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('import.error.execute'));
      setStage('preview');
    } finally {
      executingRef.current = false;
    }
  };

  /** Map internal stages onto the five user-facing steps. */
  const stepIndex = (s: Stage): number => {
    switch (s) {
      case 'upload':
        return 0;
      case 'mapping':
        return 1;
      case 'validation':
        return 2;
      case 'preview':
        return 3;
      default:
        return 4; // importing + done share the final "Import" step
    }
  };

  // ------------------------------------------------------- opening stock

  const loadBranches = useCallback(async () => {
    if (!businessId || branches.length) return;
    try {
      const body = (await apiRequestOrThrow<unknown>(
        `/api/v1/businesses/${encodeURIComponent(businessId)}/branches`,
      )) as BranchRef[];
      setBranches(Array.isArray(body) ? body : []);
    } catch {
      setBranches([]);
    }
  }, [businessId, branches.length]);

  const openStockStep = () => {
    // Prefill from the validated payload's openingQuantities.
    const lines: { sku: string; quantity: string }[] = [];
    const seen = new Set<string>();
    for (const row of validation?.rows ?? []) {
      const p = row.product as
        { openingQuantities?: { sku: string; quantity: number }[] } | undefined;
      for (const q of p?.openingQuantities ?? []) {
        if (seen.has(q.sku)) continue;
        seen.add(q.sku);
        lines.push({ sku: q.sku, quantity: String(q.quantity) });
      }
    }
    setStockLines(lines);
    setStockBranch(workspace.activeBranchId ?? '');
    setStockResult(null);
    setStockKey(crypto.randomUUID());
    void loadBranches();
  };

  const runOpeningStock = async () => {
    if (!businessId || !stockBranch) return;
    setStockBusy(true);
    setError(null);
    try {
      const result = await postOpeningStock(
        businessId,
        stockBranch,
        stockLines
          .filter((l) => l.sku.trim() && Number(l.quantity) > 0)
          .map((l) => ({ sku: l.sku.trim(), quantity: Number(l.quantity) })),
        stockKey || crypto.randomUUID(),
      );
      setStockResult(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('import.error.stock'));
    } finally {
      setStockBusy(false);
    }
  };

  /** CSV error report: one line per issue + per execute failure. */
  const downloadErrorReport = () => {
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const cell = (v: unknown) => esc(String(v ?? ''));
    const lines = [
      ['Row', 'Name', 'SKU', 'Status', 'Code', 'Field', 'Message'].map(cell).join(','),
    ];
    for (const r of validation?.rows ?? []) {
      for (const i of r.issues) {
        lines.push(
          [r.rowNumber, r.name, r.sku, r.status, i.code, i.field, i.message].map(cell).join(','),
        );
      }
    }
    for (const r of execResult?.results ?? []) {
      if (r.status === 'failed') {
        lines.push(
          [r.rowNumber, '', r.sku, 'failed', 'execute', '', r.message].map(cell).join(','),
        );
      }
    }
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `import-error-report-${fileName || 'report'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasReportableIssues =
    (validation?.rows.some((r) => r.issues.length > 0) ?? false) ||
    (execResult?.results.some((r) => r.status === 'failed') ?? false);

  // ------------------------------------------------------------------ edit

  const fieldColumnIndex = (field: ImportField): number => {
    if (!parsed) return -1;
    return mapping.findIndex((f) => f === field);
  };

  const saveRowEdit = (values: Record<string, string>) => {
    if (!editRow) return;
    const next = rows.map((r) => [...r]);
    const rowIdx = editRow.rowNumber - 1;
    for (const [field, value] of Object.entries(values)) {
      // 'sku' edits land on the SKU column, falling back to the parent
      // Product SKU column for variant groups.
      const candidates = field === 'sku' ? ['sku', 'productSku'] : [field];
      for (const f of candidates) {
        const col = fieldColumnIndex(f as ImportField);
        if (col >= 0 && next[rowIdx]) {
          next[rowIdx]![col] = value;
          break;
        }
      }
    }
    setRows(next);
    setEditRow(null);
    setValidation(null);
    if (stage === 'preview') void revalidate(excludedRows, next);
  };

  // ------------------------------------------------------------------ gate

  if (!isApi) {
    return (
      <div className="catalog-page">
        <Alert tone="info" title={t('import.demo.title')}>
          <p>{t('import.demo.body')}</p>
        </Alert>
      </div>
    );
  }
  if (!canManage) {
    return (
      <div className="catalog-page">
        <Alert tone="warning" title={t('import.denied.title')}>
          <p>{t('import.denied.body')}</p>
        </Alert>
      </div>
    );
  }

  const summary = validation?.summary;
  const hasBlockingErrors = (summary?.errors ?? 0) > 0;

  return (
    <div className={`catalog-page import-page${embedded ? ' import-page--embedded' : ''}`}>
      {!embedded ? (
        <header className="page-header" data-tour="import-header">
          <div>
            <h1>
              {t('import.title')}
              <ContextualHelp termId="productImport" />
            </h1>
            <p className="page-header__sub">{t('import.subtitle')}</p>
          </div>
          <div className="page-header__actions">
            <Button variant="secondary" onClick={handleClose}>
              {t('import.backToProducts')}
            </Button>
          </div>
        </header>
      ) : null}

      <ol
        className="import-steps"
        aria-label={t('import.steps.label')}
        data-tour="import-steps"
      >
        {(['upload', 'mapping', 'validation', 'preview', 'importing'] as const).map((s, i) => (
          <li
            key={s}
            className={`import-steps__item${stepIndex(stage) === i ? ' import-steps__item--active' : ''}`}
          >
            <span className="import-steps__num">{i + 1}</span>
            {t(`import.steps.${s === 'importing' ? 'done' : s}` as Parameters<typeof t>[0])}
          </li>
        ))}
      </ol>

      {error ? (
        <Alert tone="danger" title={t('import.error.title')}>
          <p>{error}</p>
        </Alert>
      ) : null}

      {/* ---------------------------------------------------------- upload */}
      {stage === 'upload' ? (
        <Card className="import-upload" data-tour="import-upload">
          <div
            className="import-dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              onFile(e.dataTransfer.files?.[0]);
            }}
          >
            <input
              ref={fileInput}
              type="file"
              accept=".csv,.xlsx"
              className="import-dropzone__input"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
            <p className="import-dropzone__title">{t('import.upload.dropTitle')}</p>
            <p className="import-dropzone__hint">{t('import.upload.dropHint')}</p>
            <Button variant="primary" loading={busy} onClick={() => fileInput.current?.click()}>
              {t('import.upload.browse')}
            </Button>
          </div>
          <div className="import-templates">
            <span>{t('import.templates.label')}</span>
            <Button variant="ghost" className="btn--sm" onClick={() => downloadTemplate('csv')}>
              {t('import.templates.csv')}
            </Button>
            <Button variant="ghost" className="btn--sm" onClick={() => downloadTemplate('xlsx')}>
              {t('import.templates.xlsx')}
            </Button>
          </div>
        </Card>
      ) : null}

      {/* --------------------------------------------------------- mapping */}
      {stage === 'mapping' && parsed ? (
        <Card>
          <h2 className="form-section__title">{t('import.mapping.title')}</h2>
          <p className="import-meta">
            {t('import.mapping.meta', {
              file: fileName,
              industry: parsed.industry.toLowerCase(),
              rows: parsed.rows.length,
              cols: parsed.columns.length,
            })}
          </p>
          {parsed.sheets.length > 1 ? (
            <label className="field import-sheet">
              <span className="field__label">{t('import.mapping.sheet')}</span>
              <select
                className="field__input"
                value={sheetName}
                onChange={(e) => reparseSheet(e.target.value)}
              >
                {parsed.sheets.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name} ({s.rowCount})
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <Table>
            <THead>
              <TR>
                <TH>{t('import.mapping.colHeader')}</TH>
                <TH>{t('import.mapping.samples')}</TH>
                <TH>{t('import.mapping.suggestion')}</TH>
                <TH>{t('import.mapping.field')}</TH>
              </TR>
            </THead>
            <TBody>
              {parsed.suggestions.map((s) => (
                <TR key={s.index}>
                  <TD>
                    <strong>{s.header || t('import.mapping.blankHeader')}</strong>
                  </TD>
                  <TD>
                    <span className="import-samples">
                      {s.samples.slice(0, 3).join(' · ') || '—'}
                    </span>
                  </TD>
                  <TD>
                    <Badge
                      tone={
                        s.suggestion.confidence === 'high'
                          ? 'success'
                          : s.suggestion.confidence === 'medium'
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {t(`import.confidence.${s.suggestion.confidence}` as Parameters<typeof t>[0])}
                    </Badge>{' '}
                    <span className="import-reason">{s.suggestion.reason}</span>
                  </TD>
                  <TD>
                    <select
                      className="field__input"
                      value={mapping[s.index] ?? 'ignore'}
                      onChange={(e) => {
                        const next = [...mapping];
                        next[s.index] = e.target.value;
                        setMapping(next);
                      }}
                    >
                      {(parsed.mappingOptions ?? []).map((o) => (
                        <option key={o.field} value={o.field}>
                          {o.label}
                        </option>
                      ))}
                      {/* attr: fields may not be in mappingOptions if the
                          catalog changed — keep the current value selectable. */}
                      {mapping[s.index]?.startsWith('attr:') &&
                      !(parsed.mappingOptions ?? []).some((o) => o.field === mapping[s.index]) ? (
                        <option value={mapping[s.index]!}>{mapping[s.index]}</option>
                      ) : null}
                    </select>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <div className="import-actions">
            <Button variant="secondary" onClick={() => setStage('upload')}>
              {t('import.back')}
            </Button>
            <Button variant="primary" loading={busy} onClick={() => void runValidate()}>
              {t('import.mapping.validate')}
            </Button>
          </div>
        </Card>
      ) : null}

      {/* ----------------------------------------------------- validation */}
      {stage === 'validation' && validation ? (
        <Card>
          <h2 className="form-section__title">{t('import.validation.title')}</h2>
          <div className="catalog-summary">
            {[
              { label: t('import.summary.total'), value: summary?.totalRows ?? 0 },
              {
                label: t('import.summary.valid'),
                value: (summary?.valid ?? 0) + (summary?.warnings ?? 0),
              },
              { label: t('import.summary.warnings'), value: summary?.warnings ?? 0 },
              { label: t('import.summary.errors'), value: summary?.errors ?? 0 },
              { label: t('import.summary.duplicates'), value: summary?.duplicates ?? 0 },
              { label: t('import.summary.excluded'), value: summary?.excluded ?? 0 },
              { label: t('import.summary.variants'), value: summary?.variantRows ?? 0 },
            ].map((c) => (
              <Card key={c.label} className="catalog-summary__card">
                <span className="catalog-summary__value">{c.value}</span>
                <span className="catalog-summary__label">{c.label}</span>
              </Card>
            ))}
          </div>

          {validation.groups.length > 0 ? (
            <Alert tone="info" title={t('import.groups.title')}>
              <ul className="import-groups">
                {validation.groups.map((g) => (
                  <li key={g.key}>
                    {t('import.groups.item', {
                      name: g.name,
                      count: g.variantCount,
                      rows: g.rowNumbers.join(', '),
                    })}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}

          {hasBlockingErrors ? (
            <Alert tone="warning" title={t('import.validation.blocked')}>
              <p>{t('import.validation.blockedBody', { count: summary?.errors ?? 0 })}</p>
            </Alert>
          ) : null}

          <div className="import-actions">
            <Button variant="secondary" onClick={() => setStage('mapping')}>
              {t('import.back')}
            </Button>
            <Button variant="primary" onClick={() => setStage('preview')}>
              {t('import.validation.continue')}
            </Button>
          </div>
        </Card>
      ) : null}

      {/* --------------------------------------------------------- preview */}
      {stage === 'preview' && validation ? (
        <>
          {hasBlockingErrors ? (
            <Alert tone="warning" title={t('import.validation.blocked')}>
              <p>{t('import.validation.blockedBody', { count: summary?.errors ?? 0 })}</p>
            </Alert>
          ) : null}

          <Card className="catalog-table-card">
            <Table>
              <THead>
                <TR>
                  <TH>{t('import.preview.row')}</TH>
                  <TH>{t('import.preview.name')}</TH>
                  <TH>{t('import.preview.sku')}</TH>
                  <TH>{t('import.preview.type')}</TH>
                  <TH>{t('import.preview.price')}</TH>
                  <TH>{t('import.preview.status')}</TH>
                  <TH>{t('import.preview.issues')}</TH>
                  <TH>{t('import.preview.actions')}</TH>
                </TR>
              </THead>
              <TBody>
                {validation.rows.slice(0, MAX_PREVIEW_ROWS).map((r) => (
                  <TR key={r.rowNumber}>
                    <TD>{r.rowNumber}</TD>
                    <TD>
                      {r.name ?? '—'}
                      {(r.variantCount ?? 0) > 1 ? (
                        <span className="product-cell__meta">
                          {' '}
                          {t('catalog.variants.count', { count: r.variantCount ?? 0 })}
                        </span>
                      ) : null}
                    </TD>
                    <TD>
                      <code className="sku">{r.sku ?? '—'}</code>
                    </TD>
                    <TD>{r.productTypeKey ?? '—'}</TD>
                    <TD>{r.sellingPrice ?? '—'}</TD>
                    <TD>
                      <Badge
                        tone={
                          r.status === 'valid'
                            ? 'success'
                            : r.status === 'warning'
                              ? 'warning'
                              : r.status === 'duplicate'
                                ? 'info'
                                : r.status === 'excluded'
                                  ? 'neutral'
                                  : 'danger'
                        }
                      >
                        {t(`import.status.${r.status}` as Parameters<typeof t>[0])}
                      </Badge>
                    </TD>
                    <TD>
                      {r.issues.length ? (
                        <ul className="import-issues">
                          {r.issues.slice(0, 3).map((i, idx) => (
                            <li key={idx} title={i.message}>
                              {i.message.length > 60 ? `${i.message.slice(0, 60)}…` : i.message}
                            </li>
                          ))}
                          {r.issues.length > 3 ? <li>+{r.issues.length - 3}</li> : null}
                        </ul>
                      ) : (
                        '—'
                      )}
                    </TD>
                    <TD>
                      <span className="row-actions">
                        <Button variant="ghost" className="btn--sm" onClick={() => setEditRow(r)}>
                          {t('import.preview.edit')}
                        </Button>
                        <Button
                          variant="ghost"
                          className="btn--sm"
                          onClick={() => toggleExclude(r.rowNumber)}
                        >
                          {excludedRows.has(r.rowNumber)
                            ? t('import.preview.include')
                            : t('import.preview.exclude')}
                        </Button>
                      </span>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            {validation.rows.length > MAX_PREVIEW_ROWS ? (
              <p className="catalog-count">
                {t('import.preview.truncated', {
                  shown: MAX_PREVIEW_ROWS,
                  total: validation.rows.length,
                })}
              </p>
            ) : null}
          </Card>

          <div className="import-actions">
            <Button variant="secondary" onClick={() => setStage('validation')}>
              {t('import.back')}
            </Button>
            <Button variant="secondary" loading={busy} onClick={() => void runValidate()}>
              {t('import.preview.revalidate')}
            </Button>
            {hasReportableIssues ? (
              <Button variant="ghost" onClick={downloadErrorReport}>
                {t('import.report.download')}
              </Button>
            ) : null}
            <Button
              variant="primary"
              disabled={hasBlockingErrors || busy}
              onClick={() => void runExecute()}
            >
              {t('import.preview.confirm', {
                count: (summary?.valid ?? 0) + (summary?.warnings ?? 0),
              })}
            </Button>
          </div>
        </>
      ) : null}

      {/* --------------------------------------------------------- importing */}
      {stage === 'importing' ? (
        <Card className="import-progress">
          <Spinner />
          <p>{t('import.importing')}</p>
        </Card>
      ) : null}

      {/* ------------------------------------------------------------ done */}
      {stage === 'done' && execResult ? (
        <Card>
          <h2 className="form-section__title">{t('import.done.title')}</h2>
          <div className="catalog-summary">
            {[
              { label: t('import.summary.total'), value: execResult.summary.totalRows },
              { label: t('import.done.created'), value: execResult.summary.created },
              { label: t('import.done.skipped'), value: execResult.summary.skipped },
              { label: t('import.done.failed'), value: execResult.summary.failed },
            ].map((c) => (
              <Card key={c.label} className="catalog-summary__card">
                <span className="catalog-summary__value">{c.value}</span>
                <span className="catalog-summary__label">{c.label}</span>
              </Card>
            ))}
          </div>
          {execResult.results.some((r) => r.status === 'failed') ? (
            <Alert tone="warning" title={t('import.done.failures')}>
              <ul className="import-issues">
                {execResult.results
                  .filter((r) => r.status === 'failed')
                  .map((r) => (
                    <li key={r.rowNumber}>
                      {t('import.done.failureRow', {
                        row: r.rowNumber,
                        sku: r.sku ?? '—',
                        message: r.message ?? '',
                      })}
                    </li>
                  ))}
              </ul>
            </Alert>
          ) : null}

          {/* Optional opening-stock step — completely separate from catalog. */}
          <div className="import-stock">
            <h3 className="form-section__title">{t('import.stock.title')}</h3>
            <p className="import-meta">{t('import.stock.hint')}</p>
            {stockLines.length === 0 ? (
              <p className="form-section__empty">{t('import.stock.empty')}</p>
            ) : (
              <>
                <label className="field">
                  <span className="field__label">{t('import.stock.branch')}</span>
                  <select
                    className="field__input"
                    value={stockBranch}
                    onChange={(e) => setStockBranch(e.target.value)}
                  >
                    <option value="">{t('import.stock.selectBranch')}</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </label>
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('import.stock.sku')}</TH>
                      <TH>{t('import.stock.qty')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {stockLines.map((l, i) => (
                      <TR key={l.sku}>
                        <TD>
                          <code className="sku">{l.sku}</code>
                        </TD>
                        <TD>
                          <input
                            className="field__input"
                            type="number"
                            min="0"
                            step="any"
                            value={l.quantity}
                            onChange={(e) => {
                              const next = [...stockLines];
                              next[i] = { ...next[i]!, quantity: e.target.value };
                              setStockLines(next);
                            }}
                          />
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
                <Button
                  variant="secondary"
                  loading={stockBusy}
                  disabled={!stockBranch || stockBusy}
                  onClick={() => void runOpeningStock()}
                >
                  {t('import.stock.post')}
                </Button>
                {stockResult ? (
                  <ul className="import-issues">
                    {stockResult.results.map((r, i) => (
                      <li key={i}>
                        {r.sku}: {t(`import.stock.${r.status}` as Parameters<typeof t>[0])}
                        {r.message ? ` — ${r.message}` : ''}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            )}
          </div>

          <div className="import-actions">
            {hasReportableIssues ? (
              <Button variant="secondary" onClick={downloadErrorReport}>
                {t('import.report.download')}
              </Button>
            ) : null}
            <Button variant="secondary" onClick={handleClose}>
              {t('import.done.goProducts')}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setStage('upload');
                setParsed(null);
                setValidation(null);
                setExecResult(null);
                setRows([]);
                setMapping([]);
                setExcludedRows(new Set());
                setStockLines([]);
                setStockResult(null);
                setStockKey('');
                setFile(null);
              }}
            >
              {t('import.done.another')}
            </Button>
          </div>
        </Card>
      ) : null}

      {/* ------------------------------------------------------------ edit */}
      <RowEditDialog
        row={editRow}
        rawRow={editRow ? rows[editRow.rowNumber - 1] : undefined}
        mapping={mapping}
        onClose={() => setEditRow(null)}
        onSave={saveRowEdit}
      />
    </div>
  );
}

/** Inline editor for the core mapped fields of one spreadsheet row. Writes
 * back into the raw row cells so re-validation stays authoritative. */
function RowEditDialog({
  row,
  rawRow,
  mapping,
  onClose,
  onSave,
}: {
  row: ImportRowResult | null;
  rawRow: string[] | undefined;
  mapping: (string | null)[];
  onClose: () => void;
  onSave: (values: Record<string, string>) => void;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    // Prefill from the raw spreadsheet cells — error/duplicate rows have no
    // `product` payload, and blanking their cells would destroy the data.
    if (!rawRow) {
      setValues({});
      return;
    }
    const cell = (field: ImportField): string => {
      const candidates = field === 'sku' ? ['sku', 'productSku'] : [field];
      for (const f of candidates) {
        const idx = mapping.indexOf(f);
        if (idx >= 0) return rawRow[idx] ?? '';
      }
      return '';
    };
    setValues({
      name: cell('name'),
      sku: cell('sku'),
      productTypeKey: cell('productType'),
      brand: cell('brand'),
      sellingPrice: cell('sellingPrice'),
      costPrice: cell('costPrice'),
      unit: cell('unit'),
      description: cell('description'),
    });
  }, [row, rawRow, mapping]);

  if (!row) return null;
  const editable: { field: ImportField; key: string }[] = [
    { field: 'name', key: 'name' },
    { field: 'sku', key: 'sku' },
    { field: 'productType', key: 'productTypeKey' },
    { field: 'brand', key: 'brand' },
    { field: 'sellingPrice', key: 'sellingPrice' },
    { field: 'costPrice', key: 'costPrice' },
    { field: 'unit', key: 'unit' },
    { field: 'description', key: 'description' },
  ];
  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={t('import.edit.title', { row: row.rowNumber })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('import.edit.cancel')}
          </Button>
          <Button variant="primary" onClick={() => onSave(values)}>
            {t('import.edit.save')}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        {editable.map(({ field, key }) => {
          const candidates = field === 'sku' ? ['sku', 'productSku'] : [field];
          const colIdx = candidates.map((f) => mapping.indexOf(f)).find((i) => i >= 0) ?? -1;
          const disabled = colIdx < 0;
          return (
            <TextField
              key={field}
              label={t(`import.edit.${key}` as Parameters<typeof t>[0])}
              value={values[key] ?? ''}
              disabled={disabled}
              hint={disabled ? t('import.edit.unmapped') : undefined}
              onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
            />
          );
        })}
      </div>
      <p className="import-meta">{t('import.edit.note')}</p>
    </Dialog>
  );
}
