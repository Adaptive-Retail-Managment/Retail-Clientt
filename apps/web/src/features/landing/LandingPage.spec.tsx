import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../../lib/i18n/i18n';
import * as serviceMode from '../../lib/service-mode';
import { resetServiceModeForTests } from '../../lib/service-mode';
import { LandingPage } from './LandingPage';

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <I18nProvider>
        <LandingPage />
      </I18nProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetServiceModeForTests();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  resetServiceModeForTests();
});

describe('LandingPage', () => {
  it('renders the hero with primary and secondary CTAs', () => {
    renderPage();
    expect(
      screen.getByRole('heading', {
        name: /manage better\. grow smarter\./i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start Managing Smarter' })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(screen.getByRole('link', { name: 'Explore the Platform' })).toHaveAttribute(
      'href',
      '/demo',
    );
  });

  it('presents all four industries', () => {
    renderPage();
    expect(screen.getAllByText('Grocery & Food').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Fashion & Clothing').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Pharmacy & Medicine').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Cosmetics & Beauty').length).toBeGreaterThanOrEqual(1);
  });

  it('shows core capabilities and AI advisory guardrail', () => {
    renderPage();
    expect(screen.getByText('Inventory Management')).toBeInTheDocument();
    expect(screen.getByText('Point of Sale')).toBeInTheDocument();
    expect(screen.getByText(/advisory only:/i)).toBeInTheDocument();
  });

  it('supports switching between monthly and yearly ETB pricing', () => {
    renderPage();
    expect(screen.getByText('499')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Yearly' }));
    expect(screen.getByText('4,990')).toBeInTheDocument();
  });

  it('toggles the mobile navigation menu', () => {
    renderPage();
    const toggle = screen.getByRole('button', { name: /open navigation menu/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('includes sign-in and system status links in the footer', () => {
    renderPage();
    expect(screen.getAllByRole('link', { name: 'Sign In' })[0]!).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'System status' })).toHaveAttribute('href', '/status');
  });
  it('exits demo mode to /login when Sign In is clicked in unpinned demo mode', () => {
    const exitSpy = vi.spyOn(serviceMode, 'exitDemoMode').mockImplementation(() => {});
    renderPage();
    fireEvent.click(screen.getAllByRole('link', { name: 'Sign In' })[0]!);
    expect(exitSpy).toHaveBeenCalledTimes(1);
    expect(exitSpy).toHaveBeenCalledWith();
    exitSpy.mockRestore();
  });

  it('exits demo mode to /register when Get Started is clicked in unpinned demo mode', () => {
    const exitSpy = vi.spyOn(serviceMode, 'exitDemoMode').mockImplementation(() => {});
    renderPage();
    fireEvent.click(screen.getByRole('link', { name: 'Start Managing Smarter' }));
    expect(exitSpy).toHaveBeenCalledTimes(1);
    expect(typeof exitSpy.mock.calls[0]?.[0]).toBe('function');
    exitSpy.mockRestore();
  });

  it('respects pinned demo mode without overriding the pin', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'demo');
    resetServiceModeForTests();
    const exitSpy = vi.spyOn(serviceMode, 'exitDemoMode').mockImplementation(() => {});
    renderPage();
    expect(screen.getByRole('link', { name: 'Start Managing Smarter' })).toHaveAttribute(
      'href',
      '/demo',
    );
    fireEvent.click(screen.getAllByRole('link', { name: 'Sign In' })[0]!);
    expect(exitSpy).not.toHaveBeenCalled();
    exitSpy.mockRestore();
  });
});

describe('LandingPage api mode', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
  });

  it('routes every "Get Started" CTA to /register, never /demo', () => {
    renderPage();

    expect(screen.getByRole('link', { name: 'Start Managing Smarter' })).toHaveAttribute(
      'href',
      '/register',
    );
    const getStartedLinks = screen.getAllByRole('link', { name: 'Get Started' });
    expect(getStartedLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of getStartedLinks) {
      expect(link).toHaveAttribute('href', '/register');
    }
  });

  it('keeps "Sign In" on /login and "Explore the Platform" on /demo', () => {
    renderPage();

    expect(screen.getAllByRole('link', { name: 'Sign In' })[0]!).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Explore the Platform' })).toHaveAttribute(
      'href',
      '/demo',
    );
  });
});
