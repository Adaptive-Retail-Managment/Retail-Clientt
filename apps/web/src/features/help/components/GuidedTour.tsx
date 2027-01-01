import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useHelp } from '../help-context';
import type { TourStepDef } from '../types';
import '../help.css';

/**
 * Guided-tour overlay: spotlights the real UI element named by each step's
 * `target` selector and shows a step card with explanation, progress and
 * controls (Previous / Next / Skip / Exit / Restart).
 *
 * Route handling: when a step declares `route`, the overlay navigates there
 * first, then polls briefly for the target element so page loads, lazy
 * renders and modals don't break the tour. A missing target degrades to a
 * centered card — the tour never gets stuck on an absent element.
 *
 * The overlay is purely presentational: it never submits forms or triggers
 * consequential actions — steps only navigate and highlight.
 */

const POLL_MS = 120;
const POLL_TIMEOUT_MS = 2500;
/** Steps flagged `waitForTarget` wait for the user to act (e.g. open a
 *  dialog) — poll patiently instead of degrading to a centered card. */
const WAIT_TIMEOUT_MS = 120000;
const POPOVER_WIDTH = 340;
const POPOVER_GAP = 14;
const VIEWPORT_MARGIN = 12;

type TargetState = { kind: 'pending' } | { kind: 'found'; rect: DOMRect } | { kind: 'missing' };

function useStepTarget(step: TourStepDef | undefined, runId: number): TargetState {
  const location = useLocation();
  const [state, setState] = useState<TargetState>({ kind: 'pending' });
  const lastRect = useRef<DOMRect | null>(null);
  const target = step?.target;
  const waitForTarget = step?.waitForTarget === true;

  useEffect(() => {
    lastRect.current = null;
    if (!target) {
      setState({ kind: 'missing' });
      return;
    }
    setState({ kind: 'pending' });
    let cancelled = false;
    const started = Date.now();

    const measure = () => {
      if (cancelled) return;
      const el = document.querySelector(target);
      if (el) {
        const rect = el.getBoundingClientRect();
        // Elements hidden inside collapsed containers report zero boxes.
        if (rect.width > 0 && rect.height > 0) {
          const prev = lastRect.current;
          const moved =
            !prev ||
            Math.abs(prev.top - rect.top) > 1 ||
            Math.abs(prev.left - rect.left) > 1 ||
            Math.abs(prev.width - rect.width) > 1 ||
            Math.abs(prev.height - rect.height) > 1;
          lastRect.current = rect;
          if (moved) setState({ kind: 'found', rect });
          return true;
        }
      }
      return false;
    };

    let found = measure();
    const timeout = waitForTarget ? WAIT_TIMEOUT_MS : POLL_TIMEOUT_MS;
    const timer = window.setInterval(() => {
      if (found || Date.now() - started > timeout) {
        window.clearInterval(timer);
        if (!cancelled && !found) setState({ kind: 'missing' });
        return;
      }
      found = measure() || found;
    }, POLL_MS);

    // Re-measure on resize/scroll so the spotlight tracks layout shifts.
    const onReflow = () => measure();
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [target, waitForTarget, runId, location.pathname, location.search]);

  return state;
}

interface PopoverPosition {
  top: number;
  left: number;
  placement: 'top' | 'bottom' | 'left' | 'right' | 'center';
}

function computePosition(
  rect: DOMRect | null,
  preferred: TourStepDef['placement'],
): PopoverPosition {
  if (!rect) return { top: 0, left: 0, placement: 'center' };
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pw = Math.min(POPOVER_WIDTH, vw - VIEWPORT_MARGIN * 2);

  const fits = (top: number, left: number) =>
    top >= VIEWPORT_MARGIN &&
    left >= VIEWPORT_MARGIN &&
    top + 220 <= vh - VIEWPORT_MARGIN &&
    left + pw <= vw - VIEWPORT_MARGIN;

  const center = {
    top: Math.max(VIEWPORT_MARGIN, (vh - 220) / 2),
    left: Math.max(VIEWPORT_MARGIN, (vw - pw) / 2),
    placement: 'center' as const,
  };

  const candidates: PopoverPosition[] = [];
  const order: NonNullable<TourStepDef['placement']>[] =
    preferred === 'top'
      ? ['top', 'bottom', 'right', 'left']
      : preferred === 'bottom'
        ? ['bottom', 'top', 'right', 'left']
        : preferred === 'left'
          ? ['left', 'right', 'top', 'bottom']
          : preferred === 'right'
            ? ['right', 'left', 'top', 'bottom']
            : ['bottom', 'top', 'right', 'left'];

  for (const p of order) {
    if (p === 'center') continue;
    let top = 0;
    let left = 0;
    if (p === 'top') {
      top = rect.top - 12 - 220;
      left = rect.left + rect.width / 2 - pw / 2;
    } else if (p === 'bottom') {
      top = rect.bottom + POPOVER_GAP;
      left = rect.left + rect.width / 2 - pw / 2;
    } else if (p === 'left') {
      top = rect.top + rect.height / 2 - 110;
      left = rect.left - pw - POPOVER_GAP;
    } else {
      top = rect.top + rect.height / 2 - 110;
      left = rect.right + POPOVER_GAP;
    }
    top = Math.min(Math.max(top, VIEWPORT_MARGIN), vh - VIEWPORT_MARGIN - 220);
    left = Math.min(Math.max(left, VIEWPORT_MARGIN), vw - VIEWPORT_MARGIN - pw);
    const pos = { top, left, placement: p };
    if (fits(top, left)) return pos;
    candidates.push(pos);
  }
  return candidates[0] ?? center;
}

export function GuidedTour() {
  const { t } = useTranslation();
  const { activeTour, stepIndex, nextStep, prevStep, restartTour, skipTour, exitTour, industry } =
    useHelp();
  const location = useLocation();
  const navigate = useNavigate();
  const cardRef = useRef<HTMLDivElement>(null);
  const [runId, setRunId] = useState(0);

  const step = activeTour?.steps[stepIndex];
  const waitForTarget = step?.waitForTarget === true;
  const target = useStepTarget(step, runId);

  // Navigate to the step's route before measuring its target.
  useEffect(() => {
    if (!step?.route) return;
    if (location.pathname !== step.route) {
      navigate(step.route);
    }
  }, [step, location.pathname, navigate]);

  // Keep the card inside the viewport on small screens.
  useLayoutEffect(() => {
    cardRef.current?.scrollIntoView({ block: 'nearest' });
  }, [stepIndex]);

  if (!activeTour || !step) return null;

  const total = activeTour.steps.length;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === total - 1;
  const rect = target.kind === 'found' ? target.rect : null;
  const pos = computePosition(rect, step.placement);

  const industryNoteKey = step.industryNoteKeys?.[industry ?? 'grocery'];
  const title = t(step.titleKey as TranslationKey);
  const body = t(step.bodyKey as TranslationKey);
  const tip = step.tipKey ? t(step.tipKey as TranslationKey) : null;
  const industryNote = industryNoteKey ? t(industryNoteKey as TranslationKey) : null;

  return (
    <div className="guided-tour" role="dialog" aria-modal="false" aria-label={title}>
      {/* Spotlight frame: four shadowed panels around the highlighted rect. */}
      {rect ? (
        <div
          className="guided-tour__spot"
          style={{
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
          }}
          aria-hidden="true"
        />
      ) : null}
      {/* Click-catcher keeps pointer events off the page behind the tour. */}
      <div className="guided-tour__backdrop" onClick={() => exitTour()} aria-hidden="true" />

      <div
        ref={cardRef}
        className={`guided-tour__card guided-tour__card--${pos.placement}`}
        style={{ top: pos.top, left: pos.left, width: POPOVER_WIDTH }}
      >
        <header className="guided-tour__head">
          <div
            className="guided-tour__progress"
            aria-label={t('help.tour.progress', { current: stepIndex + 1, total })}
          >
            {Array.from({ length: total }, (_, i) => (
              <span
                key={i}
                className={`guided-tour__dot${i === stepIndex ? ' guided-tour__dot--active' : ''}${i < stepIndex ? ' guided-tour__dot--done' : ''}`}
              />
            ))}
          </div>
          <button
            type="button"
            className="guided-tour__close"
            aria-label={t('help.tour.exit')}
            onClick={() => exitTour()}
          >
            ×
          </button>
        </header>

        <h2 className="guided-tour__title">{title}</h2>
        <p className="guided-tour__body">{body}</p>
        {industryNote ? <p className="guided-tour__note">{industryNote}</p> : null}
        {tip ? <p className="guided-tour__tip">{tip}</p> : null}
        {target.kind === 'missing' ? (
          <p className="guided-tour__missing">{t('help.tour.elementMissing')}</p>
        ) : null}
        {target.kind === 'pending' && waitForTarget ? (
          <p className="guided-tour__waiting">{t('help.tour.waitingForElement')}</p>
        ) : null}

        <footer className="guided-tour__foot">
          <span className="guided-tour__count">
            {t('help.tour.stepOf', { current: stepIndex + 1, total })}
          </span>
          <div className="guided-tour__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={restartTour}>
              {t('help.tour.restart')}
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={skipTour}>
              {t('help.tour.skip')}
            </button>
            {!isFirst ? (
              <button type="button" className="btn btn--secondary btn--sm" onClick={prevStep}>
                {t('help.tour.previous')}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => {
                if (isLast) {
                  // Completing the tour records progress only — never submits
                  // any business operation.
                  nextStep();
                } else {
                  nextStep();
                  setRunId((n) => n + 1);
                }
              }}
            >
              {isLast ? t('help.tour.finish') : t('help.tour.next')}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
