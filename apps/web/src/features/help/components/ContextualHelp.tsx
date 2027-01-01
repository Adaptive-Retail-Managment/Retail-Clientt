import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useHelp } from '../help-context';
import { CONTEXTUAL_HELP } from '../content/contextual';
import '../help.css';

/**
 * Contextual help trigger: a small "?" affordance placed next to page titles,
 * buttons, form fields and unfamiliar business terms. Clicking opens a
 * beginner-friendly popover explaining what the thing means, why it is
 * needed, whether it is required, a valid example, and what happens after
 * submission — plus an optional industry-specific note and a link into the
 * Help Center article.
 *
 * The popover is local UI only — it never mutates form state.
 */
export function ContextualHelp({ termId }: { termId: string }) {
  const { t, locale } = useTranslation();
  const { industry, openHelpCenter } = useHelp();
  const def = CONTEXTUAL_HELP[termId];
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!def) return null;

  const industryTipKey = def.industryTipKeys?.[industry ?? 'grocery'];
  const industryTip = industryTipKey ? t(industryTipKey as TranslationKey) : null;

  return (
    <span className="ctx-help" ref={rootRef}>
      <button
        type="button"
        className="ctx-help__trigger"
        aria-expanded={open}
        aria-label={t('help.ctx.open', { term: t(def.titleKey as TranslationKey) })}
        onClick={() => setOpen((v) => !v)}
      >
        ?
      </button>
      {open ? (
        <div
          className="ctx-help__pop"
          role="note"
          aria-label={t(def.titleKey as TranslationKey)}
          lang={locale}
        >
          <p className="ctx-help__title">{t(def.titleKey as TranslationKey)}</p>
          <p className="ctx-help__summary">{t(def.summaryKey as TranslationKey)}</p>
          {def.meaningKey ? (
            <p className="ctx-help__row">
              <strong>{t('help.ctx.meaning')}</strong> {t(def.meaningKey as TranslationKey)}
            </p>
          ) : null}
          {def.whyNeededKey ? (
            <p className="ctx-help__row">
              <strong>{t('help.ctx.whyNeeded')}</strong> {t(def.whyNeededKey as TranslationKey)}
            </p>
          ) : null}
          {def.required !== undefined ? (
            <p className="ctx-help__row">
              <strong>{t('help.ctx.required')}</strong>{' '}
              {t(def.required ? 'help.ctx.requiredYes' : 'help.ctx.requiredNo')}
            </p>
          ) : null}
          {def.exampleKey ? (
            <p className="ctx-help__row">
              <strong>{t('help.ctx.example')}</strong> {t(def.exampleKey as TranslationKey)}
            </p>
          ) : null}
          {def.afterSubmitKey ? (
            <p className="ctx-help__row">
              <strong>{t('help.ctx.afterSubmit')}</strong> {t(def.afterSubmitKey as TranslationKey)}
            </p>
          ) : null}
          {industryTip ? <p className="ctx-help__industry">{industryTip}</p> : null}
          {def.articleId ? (
            <button
              type="button"
              className="ctx-help__more"
              onClick={() => {
                setOpen(false);
                openHelpCenter(def.articleId);
              }}
            >
              {t('help.ctx.learnMore')}
            </button>
          ) : null}
        </div>
      ) : null}
    </span>
  );
}
