import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ThemeProvider, THEME_STORAGE_KEY } from './theme';
import { ThemeToggle } from '../../components/ThemeToggle';

beforeEach(() => {
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.removeAttribute('data-theme');
});

afterEach(() => {
  cleanup();
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.removeAttribute('data-theme');
});

describe('ThemeProvider and ThemeToggle', () => {
  it('toggles from light to dark and persists in localStorage', () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );

    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    const btn = screen.getByRole('button', { name: /switch to dark mode/i });
    expect(btn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(btn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(screen.getByRole('button', { name: /switch to light mode/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('restores the persisted theme on mount', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(screen.getByRole('button', { name: /switch to light mode/i })).toBeInTheDocument();
  });

  it('keeps multiple ThemeToggle controls synchronized', () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
        <ThemeToggle onDark />
      </ThemeProvider>,
    );

    const buttons = screen.getAllByRole('button', { name: /switch to dark mode/i });
    expect(buttons).toHaveLength(2);

    const first = buttons[0];
    if (first) {
      fireEvent.click(first);
    }
    expect(screen.getAllByRole('button', { name: /switch to light mode/i })).toHaveLength(2);
  });
});
