import { Check, Circle } from 'lucide-react';

export interface PasswordRule {
  id: string;
  label: string;
  met: boolean;
}

export function evaluatePassword(password: string): {
  rules: PasswordRule[];
  score: number;
  strength: 'empty' | 'weak' | 'fair' | 'good' | 'strong';
  label: string;
  valid: boolean;
} {
  const rules: PasswordRule[] = [
    { id: 'length', label: 'At least 8 characters', met: password.length >= 8 },
    { id: 'upper', label: 'One uppercase letter (A–Z)', met: /[A-Z]/.test(password) },
    { id: 'lower', label: 'One lowercase letter (a–z)', met: /[a-z]/.test(password) },
    { id: 'number', label: 'One number (0–9)', met: /\d/.test(password) },
    { id: 'symbol', label: 'One special character (!@#$...)', met: /[^A-Za-z0-9]/.test(password) },
  ];

  const metCount = rules.filter((r) => r.met).length;
  const valid = metCount === rules.length;

  if (!password) {
    return { rules, score: 0, strength: 'empty', label: '', valid: false };
  }
  if (metCount <= 2) {
    return { rules, score: 1, strength: 'weak', label: 'Weak', valid };
  }
  if (metCount === 3) {
    return { rules, score: 2, strength: 'fair', label: 'Fair', valid };
  }
  if (metCount === 4) {
    return { rules, score: 3, strength: 'good', label: 'Good', valid };
  }
  return { rules, score: 4, strength: 'strong', label: 'Strong', valid };
}

export function PasswordStrength({ password }: { password: string }) {
  const result = evaluatePassword(password);

  return (
    <div className="pw-strength" aria-live="polite">
      {password ? (
        <div className="pw-strength__meter-row">
          <div className="pw-strength__bars" aria-hidden="true">
            {[1, 2, 3, 4].map((level) => (
              <span
                key={level}
                className={`pw-strength__bar${
                  level <= result.score ? ` pw-strength__bar--${result.strength}` : ''
                }`}
              />
            ))}
          </div>
          <span className={`pw-strength__label pw-strength__label--${result.strength}`}>
            {result.label}
          </span>
        </div>
      ) : null}

      <ul className="pw-strength__rules">
        {result.rules.map((rule) => (
          <li
            key={rule.id}
            className={`pw-strength__rule${rule.met ? ' pw-strength__rule--met' : ''}`}
          >
            {rule.met ? (
              <Check width={13} height={13} strokeWidth={2.5} aria-hidden="true" />
            ) : (
              <Circle width={11} height={11} strokeWidth={2} aria-hidden="true" />
            )}
            <span>{rule.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
