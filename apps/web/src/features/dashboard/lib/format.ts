import { formatETB as formatETBShared } from '../../../lib/format';

/** ETB currency formatting — locale-aware via the active UI locale (P10). */
export function formatETB(amount: number): string {
  return formatETBShared(amount);
}
