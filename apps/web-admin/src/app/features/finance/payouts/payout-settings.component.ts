import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PayoutSettings, PayoutsService } from '../../../core/data/payouts.service';
import { SessionStore } from '../../../core/auth/session.store';
import { apiErrorMessage } from '../../../core/http/api-error';
import { InrPipe } from '../../../shared/pipes/inr.pipe';
import { CATEGORY, GST_CLASSIFICATION, GST_STATUS, LIABLE_PARTY, TAX_CODE, label, pct } from './payout-labels';

const FEE_CATEGORIES = ['ACCOMMODATION_RENT', 'CANCELLATION_CHARGE', 'PENALTY', 'UTILITY', 'MAINTENANCE', 'OTHER'];
const TAX_CODES = ['COMMISSION_GST', 'GST_TCS', 'ECOM_TDS'];

/**
 * Commission and tax rates (read: FINANCIAL_OPERATIONS; change: Super Admin only —
 * PAYOUT_SETTINGS_ADMINISTRATION). Rates are effective-dated and never edited: a
 * new rate applies to payments from its start, so money already split keeps the
 * rate it was split at. Rates are never back-dated, and deposits never carry
 * commission (the server refuses both).
 */
@Component({
  selector: 'os-payout-settings',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, RouterLink, InrPipe],
  template: `
    <div class="p-4 sm:p-6 max-w-[1200px] mx-auto">
      <a routerLink="/finance/owner-payouts" class="text-[13px] text-accent">← Owner payouts</a>
      <header class="mt-2 mb-4">
        <p class="text-[11px] font-semibold tracking-wider text-accent uppercase">Finance</p>
        <h1 class="text-2xl font-bold text-content">Commission and tax rates</h1>
        <p class="text-sm text-muted mt-1 max-w-3xl">
          A new rate applies to payments from its start date; payments already split keep their rate.
          @if (!canEdit()) { <span data-testid="read-only-note">Only a Super Admin can add a rate.</span> }
        </p>
      </header>

      @if (error(); as e) {
        <div class="rounded-xl border border-danger/40 bg-danger-subtle p-6 text-center" data-testid="settings-error">
          <p class="text-sm text-content">{{ e }}</p>
          <button (click)="load()" class="mt-3 h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Try again</button>
        </div>
      } @else if (settings(); as s) {
        <section class="rounded-xl border border-border bg-panel mb-4">
          <h2 class="p-4 pb-2 text-base font-semibold text-content">Zurapo commission</h2>
          <table class="w-full text-[13px]" data-testid="fee-rules">
            <thead><tr class="text-left text-[11px] uppercase text-faint">
              <th class="px-4 py-2 font-medium">On</th><th class="px-4 py-2 font-medium">Applies to</th>
              <th class="px-4 py-2 font-medium text-right">Rate</th><th class="px-4 py-2 font-medium">From</th><th class="px-4 py-2 font-medium">Note</th>
            </tr></thead>
            <tbody>
              @for (f of s.feeRules; track f.id) {
                <tr class="border-t border-border">
                  <td class="px-4 py-2">{{ categoryLabel(f.category) }}</td>
                  <td class="px-4 py-2 text-muted">{{ f.propertyName ? f.propertyName : f.ownerId ? 'One owner' : 'Everyone' }}</td>
                  <td class="px-4 py-2 text-right font-semibold">{{ pct(f.commissionBps) }}</td>
                  <td class="px-4 py-2">{{ f.effectiveFrom | date: 'd MMM y' }} @if (isFuture(f.effectiveFrom)) { <span class="text-warning">(upcoming)</span> }</td>
                  <td class="px-4 py-2 text-muted">{{ f.note || '' }}</td>
                </tr>
              }
            </tbody>
          </table>
          <p class="px-4 py-2 text-[12px] text-faint">No commission on deposits. Anything without a rule here carries no commission.</p>
          @if (canEdit()) {
            <form class="border-t border-border p-4 flex flex-wrap items-end gap-3" (ngSubmit)="addFee()" data-testid="fee-form">
              <label class="text-[12px] text-muted">On
                <select name="cat" [(ngModel)]="fee.category" class="block mt-1 h-9 rounded-lg border border-border bg-canvas px-2 text-[13px] text-content">
                  @for (c of feeCategories; track c) { <option [value]="c">{{ categoryLabel(c) }}</option> }
                </select>
              </label>
              <label class="text-[12px] text-muted">Rate (%)
                <input name="rate" type="number" min="0" max="100" step="0.01" [(ngModel)]="fee.percent" data-testid="fee-percent"
                       class="block mt-1 h-9 w-24 rounded-lg border border-border bg-canvas px-2 text-[13px] text-content" />
              </label>
              <label class="text-[12px] text-muted">From (blank = now)
                <input name="from" type="datetime-local" [(ngModel)]="fee.from" class="block mt-1 h-9 rounded-lg border border-border bg-canvas px-2 text-[13px] text-content" />
              </label>
              <label class="text-[12px] text-muted flex-1 min-w-[180px]">Note
                <input name="note" [(ngModel)]="fee.note" maxlength="500" class="block mt-1 h-9 w-full rounded-lg border border-border bg-canvas px-2 text-[13px] text-content" />
              </label>
              <button type="submit" [disabled]="busy() || fee.percent === null" data-testid="fee-add"
                      class="h-9 px-4 rounded-lg bg-accent text-white text-[13px] font-semibold disabled:opacity-50">Add rate</button>
            </form>
          }
        </section>

        <section class="rounded-xl border border-border bg-panel mb-4">
          <h2 class="p-4 pb-2 text-base font-semibold text-content">Taxes taken from each payment</h2>
          <table class="w-full text-[13px]" data-testid="tax-settings">
            <thead><tr class="text-left text-[11px] uppercase text-faint">
              <th class="px-4 py-2 font-medium">Tax</th><th class="px-4 py-2 font-medium text-right">Rate</th>
              <th class="px-4 py-2 font-medium">From</th><th class="px-4 py-2 font-medium">CA confirmed</th>
            </tr></thead>
            <tbody>
              @for (t of s.taxSettings; track t.id) {
                <tr class="border-t border-border">
                  <td class="px-4 py-2">{{ taxLabel(t.code) }}</td>
                  <td class="px-4 py-2 text-right font-semibold">{{ pct(t.rateBps) }}</td>
                  <td class="px-4 py-2">{{ t.effectiveFrom | date: 'd MMM y' }}</td>
                  <td class="px-4 py-2" [class.text-warning]="!t.caConfirmed">{{ t.caConfirmed ? 'Yes' : 'Not yet' }}</td>
                </tr>
              }
            </tbody>
          </table>
          @if (canEdit()) {
            <form class="border-t border-border p-4 flex flex-wrap items-end gap-3" (ngSubmit)="addTax()" data-testid="tax-form">
              <label class="text-[12px] text-muted">Tax
                <select name="code" [(ngModel)]="tax.code" class="block mt-1 h-9 rounded-lg border border-border bg-canvas px-2 text-[13px] text-content">
                  @for (c of taxCodes; track c) { <option [value]="c">{{ taxLabel(c) }}</option> }
                </select>
              </label>
              <label class="text-[12px] text-muted">Rate (%)
                <input name="rate" type="number" min="0" max="100" step="0.01" [(ngModel)]="tax.percent"
                       class="block mt-1 h-9 w-24 rounded-lg border border-border bg-canvas px-2 text-[13px] text-content" />
              </label>
              <label class="text-[12px] text-muted">From (blank = now)
                <input name="from" type="datetime-local" [(ngModel)]="tax.from" class="block mt-1 h-9 rounded-lg border border-border bg-canvas px-2 text-[13px] text-content" />
              </label>
              <label class="text-[12px] text-muted flex items-center gap-2 h-9">
                <input name="ca" type="checkbox" [(ngModel)]="tax.caConfirmed" /> Confirmed by the CA
              </label>
              <button type="submit" [disabled]="busy() || tax.percent === null"
                      class="h-9 px-4 rounded-lg bg-accent text-white text-[13px] font-semibold disabled:opacity-50">Add rate</button>
            </form>
          }
        </section>

        <section class="rounded-xl border border-border bg-panel">
          <h2 class="p-4 pb-2 text-base font-semibold text-content">GST on the stay</h2>
          <table class="w-full text-[13px]" data-testid="gst-rules">
            <thead><tr class="text-left text-[11px] uppercase text-faint">
              <th class="px-4 py-2 font-medium">Property type</th><th class="px-4 py-2 font-medium">Owner</th>
              <th class="px-4 py-2 font-medium">Who pays</th><th class="px-4 py-2 font-medium text-right">Rate</th>
            </tr></thead>
            <tbody>
              @for (g of s.gstTreatmentRules; track g.id) {
                <tr class="border-t border-border">
                  <td class="px-4 py-2">{{ classLabel(g.classification) }}</td>
                  <td class="px-4 py-2 text-muted">{{ gstStatusLabel(g.ownerGstStatus) }}</td>
                  <td class="px-4 py-2">{{ liableLabel(g.liableParty) }}</td>
                  <td class="px-4 py-2 text-right">
                    @if (g.liableParty === 'EXEMPT' || g.liableParty === 'REVIEW') { — } @else {
                      {{ pct(g.rateBpsUpToSlab) }} up to {{ g.slabDailyPaisa | inr: 'exact' }}/day, {{ pct(g.rateBpsAboveSlab) }} above
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
          <p class="px-4 py-2 text-[12px] text-faint">Changed only with the CA, by a database migration — not from this page.</p>
        </section>
        @if (saveError(); as e) { <p class="mt-3 text-[13px] text-danger" data-testid="save-error">{{ e }}</p> }
        @if (saved(); as m) { <p class="mt-3 text-[13px] text-success" data-testid="save-done">{{ m }}</p> }
      } @else {
        <p class="rounded-xl border border-border bg-panel p-8 text-center text-sm text-muted">Loading rates…</p>
      }
    </div>
  `,
})
export class PayoutSettingsComponent {
  private readonly svc = inject(PayoutsService);
  private readonly session = inject(SessionStore);
  readonly canEdit = computed(() => this.session.hasCapability('PAYOUT_SETTINGS_ADMINISTRATION'));
  readonly feeCategories = FEE_CATEGORIES;
  readonly taxCodes = TAX_CODES;

  readonly settings = signal<PayoutSettings | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly saved = signal<string | null>(null);

  fee: { category: string; percent: number | null; from: string; note: string } = { category: 'ACCOMMODATION_RENT', percent: null, from: '', note: '' };
  tax: { code: string; percent: number | null; from: string; caConfirmed: boolean } = { code: 'COMMISSION_GST', percent: null, from: '', caConfirmed: false };

  readonly pct = pct;

  constructor() { this.load(); }

  load(): void {
    this.error.set(null);
    this.svc.settings().subscribe({
      next: (s) => this.settings.set(s),
      error: (e) => this.error.set(apiErrorMessage(e, 'Could not load the rates.')),
    });
  }

  addFee(): void {
    if (this.fee.percent === null) return;
    this.save(this.svc.addFeeRule({
      category: this.fee.category, commissionBps: Math.round(this.fee.percent * 100),
      effectiveFrom: this.fee.from ? new Date(this.fee.from).toISOString() : undefined, note: this.fee.note.trim() || undefined,
    }), `Commission rate added: ${this.fee.percent} % on ${label(CATEGORY, this.fee.category)}.`, () => { this.fee = { ...this.fee, percent: null, from: '', note: '' }; });
  }

  addTax(): void {
    if (this.tax.percent === null) return;
    this.save(this.svc.addTaxSetting({
      code: this.tax.code, rateBps: Math.round(this.tax.percent * 100),
      effectiveFrom: this.tax.from ? new Date(this.tax.from).toISOString() : undefined, caConfirmed: this.tax.caConfirmed,
    }), `Tax rate added: ${label(TAX_CODE, this.tax.code)} ${this.tax.percent} %.`, () => { this.tax = { ...this.tax, percent: null, from: '', caConfirmed: false }; });
  }

  private save(call: ReturnType<PayoutsService['addFeeRule']>, done: string, reset: () => void): void {
    this.busy.set(true); this.saveError.set(null); this.saved.set(null);
    call.subscribe({
      next: () => { this.busy.set(false); this.saved.set(done); reset(); this.load(); },
      error: (e) => { this.busy.set(false); this.saveError.set(apiErrorMessage(e, 'Could not add the rate.')); },
    });
  }

  isFuture(iso: string): boolean { return new Date(iso).getTime() > Date.now(); }
  categoryLabel(c: string): string { return label(CATEGORY, c); }
  taxLabel(c: string): string { return label(TAX_CODE, c); }
  classLabel(c: string): string { return label(GST_CLASSIFICATION, c); }
  gstStatusLabel(c: string): string { return label(GST_STATUS, c); }
  liableLabel(c: string): string { return label(LIABLE_PARTY, c); }
}
