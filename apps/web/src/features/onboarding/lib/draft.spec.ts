import { afterEach, describe, expect, it } from 'vitest';
import {
  clearOnboardingDraft,
  loadOnboardingDraft,
  saveOnboardingDraft,
  type OnboardingDraft,
} from './draft';

const DRAFT: Omit<OnboardingDraft, 'savedAt'> = {
  step: 'branch',
  business: { name: 'Addis Fresh', description: '', phone: '', email: '', address: '' },
  industry: 'grocery',
  branch: { name: 'Main', address: '', phone: '' },
};

afterEach(() => window.localStorage.clear());

describe('onboarding draft persistence', () => {
  it('returns null when nothing is stored', () => {
    expect(loadOnboardingDraft()).toBeNull();
  });

  it('round-trips a saved draft', () => {
    saveOnboardingDraft(DRAFT);
    const loaded = loadOnboardingDraft();
    expect(loaded).toMatchObject({
      step: 'branch',
      business: { name: 'Addis Fresh' },
      industry: 'grocery',
      branch: { name: 'Main' },
    });
    expect(loaded?.savedAt).toBeTruthy();
  });

  it('clears the draft', () => {
    saveOnboardingDraft(DRAFT);
    clearOnboardingDraft();
    expect(loadOnboardingDraft()).toBeNull();
  });

  it('returns null for corrupt payloads', () => {
    window.localStorage.setItem('arp.onboarding.draft.v1', '{not json');
    expect(loadOnboardingDraft()).toBeNull();
    window.localStorage.setItem('arp.onboarding.draft.v1', JSON.stringify({ foo: 1 }));
    expect(loadOnboardingDraft()).toBeNull();
  });
});
