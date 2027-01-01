import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../../lib/i18n/i18n';
import { en } from '../../lib/i18n/en';
import { HELP_TOURS } from './content/tours';
import { HELP_TUTORIALS } from './content/tutorials';
import { HELP_TROUBLESHOOTS } from './content/troubleshooting';
import { HELP_FAQS } from './content/faqs';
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
 *  - every i18n key referenced by tours/tutorials/FAQs/troubleshooting/
 *    contextual defs exists in the English dictionary (TranslationKey is
 *    derived from it, so a missing key is a type error — these tests guard
 *    runtime lookups too);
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
  it('covers the four-section content model', () => {
    expect(HELP_TOURS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(HELP_TOURS.map((t) => t.id)).size).toBe(HELP_TOURS.length);
    expect(HELP_TUTORIALS.length).toBeGreaterThanOrEqual(15);
    expect(HELP_FAQS.length).toBeGreaterThanOrEqual(30);
    expect(HELP_TROUBLESHOOTS.length).toBeGreaterThanOrEqual(10);
    // Cross-references must resolve: tutorials link to real tours, FAQs and
    // troubleshooting entries link to real content ids.
    const tourIds = new Set(HELP_TOURS.map((t) => t.id));
    const tutorialIds = new Set(HELP_TUTORIALS.map((t) => t.id));
    const faqIds = new Set(HELP_FAQS.map((f) => f.id));
    const tsIds = new Set(HELP_TROUBLESHOOTS.map((e) => e.id));
    for (const tutorial of HELP_TUTORIALS) {
      if (tutorial.tourId) expect(tourIds.has(tutorial.tourId)).toBe(true);
      for (const id of tutorial.relatedTutorialIds ?? []) {
        expect(tutorialIds.has(id)).toBe(true);
      }
    }
    for (const faq of HELP_FAQS) {
      const rel = faq.related;
      if (rel?.tourId) expect(tourIds.has(rel.tourId)).toBe(true);
      if (rel?.tutorialId) expect(tutorialIds.has(rel.tutorialId)).toBe(true);
      if (rel?.faqId) expect(faqIds.has(rel.faqId)).toBe(true);
      if (rel?.troubleshootId) expect(tsIds.has(rel.troubleshootId)).toBe(true);
    }
    for (const entry of HELP_TROUBLESHOOTS) {
      const rel = entry.related;
      if (rel?.tourId) expect(tourIds.has(rel.tourId)).toBe(true);
      if (rel?.tutorialId) expect(tutorialIds.has(rel.tutorialId)).toBe(true);
      if (rel?.faqId) expect(faqIds.has(rel.faqId)).toBe(true);
    }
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

  it('resolves every i18n key referenced by tutorials', () => {
    for (const tutorial of HELP_TUTORIALS) {
      expectKey(tutorial.titleKey);
      expectKey(tutorial.summaryKey);
      expectKey(tutorial.introKey);
      expectKey(tutorial.whatKey);
      expectKey(tutorial.whenKey);
      for (const key of tutorial.prerequisiteKeys) expectKey(key);
      for (const step of tutorial.steps) {
        expectKey(step.titleKey);
        expectKey(step.bodyKey);
      }
      expectKey(tutorial.exampleKey);
      for (const key of tutorial.noteKeys ?? []) expectKey(key);
      for (const key of tutorial.mistakeKeys ?? []) expectKey(key);
      for (const tip of Object.values(tutorial.industryTipKeys ?? {})) {
        expectKey(tip);
      }
      expectKey(tutorial.routeLabelKey);
    }
  });

  it('resolves every i18n key referenced by FAQs and troubleshooting', () => {
    for (const faq of HELP_FAQS) {
      expectKey(faq.questionKey);
      expectKey(faq.answerKey);
    }
    for (const entry of HELP_TROUBLESHOOTS) {
      expectKey(entry.titleKey);
      expectKey(entry.problemKey);
      for (const key of entry.causeKeys) expectKey(key);
      for (const key of entry.resolutionKeys) expectKey(key);
      expectKey(entry.escalateKey);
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
      completedTours: ['pos-checkout'],
      skippedTours: ['reports-sales'],
      tourProgress: { 'add-product': 2 },
      viewedArticles: ['tut-products'],
    };
    saveHelpStorage('user-a', state);
    expect(loadHelpStorage('user-a')).toEqual(state);
    // A different user sees a clean slate.
    expect(loadHelpStorage('user-b')).toEqual(EMPTY_HELP_STORAGE);
    expect(isTourCompleted(loadHelpStorage('user-a'), 'pos-checkout')).toBe(true);
    expect(isTourSkipped(loadHelpStorage('user-a'), 'reports-sales')).toBe(true);
  });

  it('returns empty state for anonymous users and corrupt payloads', () => {
    saveHelpStorage(null, { ...EMPTY_HELP_STORAGE, completedTours: ['add-employee'] });
    expect(loadHelpStorage(null).completedTours).toEqual(['add-employee']);
    expect(loadHelpStorage('nobody')).toEqual(EMPTY_HELP_STORAGE);

    const key = Object.keys(window.localStorage).find((k) => k.includes('arp.help.v1.'))!;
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
