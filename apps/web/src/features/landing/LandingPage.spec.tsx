import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../../lib/i18n/i18n';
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

afterEach(cleanup);

describe('LandingPage', () => {
  it('renders the hero with primary and secondary CTAs', () => {
    renderPage();
    expect(
      screen.getByRole('heading', {
        name: /one intelligent platform to manage every part of your retail business/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Explore Demo' })[0]).toHaveAttribute(
      'href',
      '/demo',
    );
    expect(screen.getAllByRole('link', { name: 'Explore Features' }).length).toBeGreaterThan(0);
  });

  it('presents all four industries', () => {
    renderPage();
    expect(screen.getByText('Grocery & Food')).toBeInTheDocument();
    expect(screen.getByText('Fashion & Clothing')).toBeInTheDocument();
    expect(screen.getByText('Pharmacy & Medicine')).toBeInTheDocument();
    expect(screen.getByText('Cosmetics & Beauty')).toBeInTheDocument();
  });

  it('labels available vs planned features honestly', () => {
    renderPage();
    // Available demo features.
    expect(screen.getAllByText('Available in demo').length).toBeGreaterThanOrEqual(7);
    // Planned capabilities are marked, not oversold.
    expect(screen.getAllByText('Planned').length).toBeGreaterThanOrEqual(3);
  });

  it('shows the seven-step how-it-works journey', () => {
    renderPage();
    expect(screen.getByText('Create or access a business')).toBeInTheDocument();
    expect(screen.getByText('Monitor performance')).toBeInTheDocument();
  });

  it('marks pricing as illustrative demo information', () => {
    renderPage();
    expect(screen.getByText(/illustrative demo information only/i)).toBeInTheDocument();
    expect(screen.getAllByText('Demo').length).toBeGreaterThanOrEqual(3);
  });

  it('includes demo disclosure in the footer and links to sign-in', () => {
    renderPage();
    expect(screen.getByText(/simulated data, no real payments/i)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Sign In' })[0]).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'System status' })).toHaveAttribute('href', '/status');
  });
});
