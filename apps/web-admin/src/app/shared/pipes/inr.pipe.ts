import { Pipe, PipeTransform } from '@angular/core';

/**
 * Formats a paise amount into a compact INR string.
 * 1872000000 (paise) -> ₹18.72L ; 312000000 -> ₹3.12L ; 950000 -> ₹9,500
 */
@Pipe({ name: 'inr', standalone: true })
export class InrPipe implements PipeTransform {
  /** `exact` keeps paise (₹7,504.76) — for ledgers and payout splits, where rounding would hide real money. */
  transform(paise: number | null | undefined, mode: 'compact' | 'full' | 'exact' = 'compact'): string {
    if (paise == null) return '—';
    // A negative amount (e.g. a refund line on an invoice) reads "−₹1,000", not "₹-1,000".
    if (paise < 0) return '−' + this.transform(-paise, mode);
    const rupees = paise / 100;
    if (mode === 'exact') {
      return '₹' + rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    if (mode === 'full') {
      return '₹' + rupees.toLocaleString('en-IN', { maximumFractionDigits: 0 });
    }
    if (rupees >= 1_00_00_000) return '₹' + (rupees / 1_00_00_000).toFixed(2) + ' Cr';
    if (rupees >= 1_00_000) return '₹' + (rupees / 1_00_000).toFixed(2) + ' L';
    if (rupees >= 1_000) return '₹' + (rupees / 1_000).toFixed(1) + 'K';
    return '₹' + rupees.toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }
}
