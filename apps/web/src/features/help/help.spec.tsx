import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../../lib/i18n/i18n';
import { en } from '../../lib/i18n/en';
import { HELP_TOURS } from './content/tours';
import { HELP_ARTICLES, HELP_FAQS } from './content/articles';
import { CONTEXTUAL_HELP } from './content/contextual';
import {
  checklistKey,
  isTourCompleted,
  isTourSkipped,
  loadHelpStorage,
  saveHelpStorage,
} from './lib/help-storage';
import { EMPTY_HELP_STORAGE, type HelpStorageState } from './types';
import { ContextualHelp } from './components/ContextualHelp';

/**
 * Help-system contract tests:
 *  - every i18n key referenced by tours/articles/FAQs/contextual defs exists
 *    in the English dictionary (TranslationKey is derived from it, so a
 *    missing key is a type error — these tests guard runtime lookups too);
 *  - tour steps use stable `[data-tour]` selectors;
 *  - persisted progress is scoped per user and survives reloads;
 *  - ContextualHelp renders an accessible trigger and a beginner-friendly
 *    popover without touching form state.
 */

function expectKey(key: string | undefined) {
  if (key === undefined) return; // optional fields may be absent
  expect(key in en, `key not in en dictionary: ${key}`).toBe(true);
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('help content integrity', () => {
  it('covers all 13 guided walkthroughs', () => {
    expect(HELP_TOURS).toHaveLength(13);
    expect(new Set(HELP_TOURS.map((t) => t.id)).size).toBe(13);
  });

  it('resolves every i18n key referenced by tours', () => {
    for (const tour of HELP_TOURS) {
      expectKey(tour.titleKey);
      expectKey(tour.descriptionKey);
      expect(tour.steps.length).toBeGreaterThan(0);
      for (const step of tour.steps) {
        expectKey(step.titleKey);
        expectKey(step.bodyKey);
        expectKey(step.tipKey);
        for (const note of Object.values(step.industryNoteKeys ?? {})) {
          expectKey(note);
        }
        if (step.target) {
          expect(step.target).toMatch(/^\[data-tour="[a-z0-9-]+"\]$/);
        }
      }
    }
  });

  it('resolves every i18n key referenced by articles and FAQs', () => {
    for (const article of HELP_ARTICLES) {
      expectKey(article.titleKey);
      expectKey(article.summaryKey);
      expectKey(article.bodyKey);
      expectKey(article.routeLabelKey);
      for (const tip of Object.values(article.industryTipKeys ?? {})) {
        expectKey(tip);
      }
    }
    for (const faq of HELP_FAQS) {
      expectKey(faq.questionKey);
      expectKey(faq.answerKey);
    }
  });

  it('resolves every i18n key referenced by contextual help defs', () => {
    for (const def of Object.values(CONTEXTUAL_HELP)) {
      expectKey(def.titleKey);
      expectKey(def.summaryKey);
      expectKey(def.meaningKey);
      expectKey(def.whyNeededKey);
      expectKey(def.exampleKey);
      expectKey(def.afterSubmitKey);
      for (const tip of Object.values(def.industryTipKeys ?? {})) {
        expectKey(tip);
      }
    }
    // Core business terms called out in the spec must exist.
    for (const term of [
      'sellingPrice',
      'costPrice',
      'openingFloat',
      'closingCash',
      'stockAdjustment',
      'grossProfit',
      'netProfit',
    ]) {
      expect(CONTEXTUAL_HELP[term], `missing contextual def: ${term}`).toBeTruthy();
    }
  });
});

describe('help storage', () => {
  it('round-trips progress per user and isolates users', () => {
    const state: HelpStorageState = {
      ...EMPTY_HELP_STORAGE,
      completedTours: ['pos-sales'],
      skippedTours: ['reports'],
      tourProgress: { 'products-add-import': 2 },
      viewedArticles: ['pricing-profit'],
    };
    saveHelpStorage('user-a', state);
    expect(loadHelpStorage('user-a')).toEqual(state);
    // A different user sees a clean slate.
    expect(loadHelpStorage('user-b')).toEqual(EMPTY_HELP_STORAGE);
    expect(isTourCompleted(loadHelpStorage('user-a'), 'pos-sales')).toBe(true);
    expect(isTourSkipped(loadHelpStorage('user-a'), 'reports')).toBe(true);
  });

  it('returns empty state for anonymous users and corrupt payloads', () => {
    saveHelpStorage(null, { ...EMPTY_HELP_STORAGE, completedTours: ['employees'] });
    expect(loadHelpStorage(null).completedTours).toEqual(['employees']);
    expect(loadHelpStorage('nobody')).toEqual(EMPTY_HELP_STORAGE);

    const key = Object.keys(window.localStorage).find((k) =>
      k.includes('arp.help.v1.'),
    )!;
    window.localStorage.setItem(key, '{not json');
    expect(loadHelpStorage(null)).toEqual(EMPTY_HELP_STORAGE);
  });

  it('scopes checklist keys per user and business', () => {
    const a = checklistKey('user-a', 'biz-1');
    const b = checklistKey('user-a', 'biz-2');
    const c = checklistKey('user-b', 'biz-1');
    expect(new Set([a, b, c]).size).toBe(3);
  });
});

describe('ContextualHelp', () => {
  function renderHelp(termId: string) {
    return render(
      <I18nProvider>
        <ContextualHelp termId={termId} />
      </I18nProvider>,
    );
  }

  it('renders an accessible trigger and opens the explanation popover', () => {
    renderHelp('sellingPrice');
    const trigger = screen.getByRole('button', { name: /Help for Selling Price/ });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    // Beginner-friendly fields from the spec: meaning, why, example.
    expect(screen.getByText(/What it means:/)).toBeInTheDocument();
    expect(screen.getByText(/Why it is needed:/)).toBeInTheDocument();
    expect(screen.getByText(/Example:/)).toBeInTheDocument();
    expect(screen.getByText('250.00')).toBeInTheDocument();
  });

  it('closes on Escape and outside pointer down', () => {
    renderHelp('openingFloat');
    const trigger = screen.getByRole('button', { name: /Help for Opening Float/ });
    fireEvent.click(trigger);
    expect(screen.getByRole('note')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('note')).not.toBeInTheDocument();

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('renders nothing for an unknown term id', () => {
    const { container } = renderHelp('not-a-real-term');
    expect(container).toBeEmptyDOMElement();
  });
});
