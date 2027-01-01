import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../lib/theme/theme';

interface ThemeToggleProps {
  /** Use on dark headers/surfaces (e.g. landing navbar, demo navbar, auth promo). */
  onDark?: boolean;
  className?: string;
}

/**
 * Global Light/Dark theme toggle button with accessible sun/moon icon.
 * Controls the single centralized ThemeProvider state across web and Electron.
 */
export function ThemeToggle({ onDark = false, className }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <button
      type="button"
      className={`theme-toggle${onDark ? ' theme-toggle--on-dark' : ''}${className ? ` ${className}` : ''}`}
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
    >
      {isDark ? (
        <Sun width={18} height={18} strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <Moon width={18} height={18} strokeWidth={1.75} aria-hidden="true" />
      )}
    </button>
  );
}
