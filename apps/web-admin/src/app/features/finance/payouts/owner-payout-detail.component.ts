import { ChangeDetectionStrategy, Component, computed, inject, input, signal, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LedgerJournal, OwnerSettlement, PayoutProfileDetail, PayoutsService } from '../../../core/data/payouts.service';
import { apiErrorMessage } from '../../../core/http/api-error';
import { InrPipe } from '../../../shared/pipes/inr.pipe';
import { ACCOUNT, BLOCKER, CATEGORY, EVENT_TYPE, PROFILE_STATUS, SETTLEMENT_STATUS, label } from './payout-labels';

/**
 * One owner's payouts (FINANCIAL_OPERATIONS): payout details, every payment's
 * split, and the ledger journals behind them — each journal balances to zero.
 */
@Component({
  selector: 'os-owner-payout-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, InrPipe],
  template: `
    <div class="p-4 sm:p-6 max-w-[1400px] mx-auto">
      <a routerLink="/finance/owner-payouts" class="text-[13px] text-accent">← Owner payouts</a>
      <header class="mt-2 mb-4">
        <p class="text-[11px] font-semibold tracking-wider text-accent uppercase">Owner payouts</p>
        <h1 class="text-2xl font-bold text-content" data-testid="owner-title">{{ profile()?.legalName || 'Owner' }}</h1>
        <a routerLink="/finance/tax-documents" [queryParams]="{ ownerId: ownerId() }" data-testid="owner-tax-documents"
           class="mt-1 inline-block text-[13px] text-accent font-medium">Tax documents for this owner →</a>
      </header>

      <section class="rounded-xl border border-border bg-panel p-4 mb-4" data-testid="owner-profile">
        @if (profileMissing()) {
          <p class="text-sm text-muted">This owner hasn’t entered payout details yet, so their payments can’t be split.</p>
        } @else if (profile(); as p) {
          <div class="flex flex-wrap gap-x-8 gap-y-2 text-[13px]">
            <p><span class="text-muted">Payout details:</span> <span class="font-semibold">{{ profileLabel(p.status) }}</span></p>
            <p><span class="text-muted">Bank:</span> {{ p.bankAccountHolder }} · {{ p.bankIfsc }} · ••••{{ p.bankAccountLast4 }}</p>
            <p><span class="text-muted">GST:</span> {{ p.gstin || p.gstStatus }}</p>
            @if (p.coolingUntil && cooling(p.coolingUntil)) { <p class="text-warning">Bank change pause until {{ p.coolingUntil | date: 'd MMM, h:mm a' }}</p> }
          </div>
          @if (p.status === 'SUBMITTED') {
            <a routerLink="/finance/payout-verification" class="mt-2 inline-block text-[13px] text-accent font-medium">Verify these details →</a>
          }
        } @else if (profileError(); as e) {
          <p class="text-sm text-danger">{{ e }}</p>
        } @else {
          <p class="text-sm text-muted">Loading payout details…</p>
        }
      </section>

      <h2 class="text-base font-semibold text-content mb-2">Payments</h2>
      @if (settlementsError(); as e) {
        <p class="rounded-xl border border-danger/40 bg-danger-subtle p-4 text-sm text-content mb-4">{{ e }}</p>
      } @else {
        <div class="rounded-xl border border-border bg-panel overflow-x-auto mb-6">
          <table class="w-full text-[13px]" data-testid="owner-settlements">
            <thead><tr class="text-left text-[11px] uppercase text-faint">
              <th class="px-4 py-2 font-medium">Payment</th><th class="px-4 py-2 font-medium">Property · booking</th>
              <th class="px-4 py-2 font-medium text-right">Paid</th><th class="px-4 py-2 font-medium text-right">Owner balance</th>
              <th class="px-4 py-2 font-medium">Status</th>
            </tr></thead>
            <tbody>
              @for (s of settlements(); track s.id) {
                <tr class="border-t border-border">
                  <td class="px-4 py-2 whitespace-nowrap">{{ s.paymentNumber }} <span class="text-faint">· {{ s.paidAt | date: 'd MMM y' }} · {{ categoryLabel(s.category) }}</span></td>
                  <td class="px-4 py-2 text-muted">{{ s.propertyName }} @if (s.bookingNumber) { · {{ s.bookingNumber }} }</td>
                  <td class="px-4 py-2 text-right">{{ s.grossPaisa | inr: 'exact' }}</td>
                  <td class="px-4 py-2 text-right font-semibold">{{ s.ownerNetPaisa === null ? '—' : (s.ownerBalancePaisa | inr: 'exact') }}</td>
                  <td class="px-4 py-2">{{ statusLabel(s.status) }} @if (s.blockers.length) { <span class="text-faint">· {{ blockerLabel(s.blockers[0]) }}</span> }</td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="px-4 py-4 text-muted">No online payments for this owner yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      }

      <h2 class="text-base font-semibold text-content mb-1">Ledger</h2>
      <p class="text-[12px] text-faint mb-2">Every entry balances to zero: + is money in / owed by Zurapo’s side, − is a credit. Entries are never edited — corrections are new entries.</p>
      @if (ledgerError(); as e) {
        <p class="rounded-xl border border-danger/40 bg-danger-subtle p-4 text-sm text-content">{{ e }}</p>
      } @else {
        <ul class="space-y-2" data-testid="owner-ledger">
          @for (j of journals(); track j.id) {
            <li class="rounded-xl border border-border bg-panel p-3">
              <div class="flex justify-between text-[13px]">
                <span class="font-semibold text-content">{{ eventLabel(j.eventType) }}</span>
                <span class="text-faint">{{ j.occurredAt | date: 'd MMM y, h:mm a' }}</span>
              </div>
              <table class="mt-2 w-full text-[12px]">
                @for (p of j.postings; track $index) {
                  <tr><td class="text-muted">{{ accountLabel(p.account) }}</td>
                    <td class="text-right font-mono" [class.text-success]="p.amountPaisa > 0">{{ p.amountPaisa > 0 ? '+' : '' }}{{ p.amountPaisa | inr: 'exact' }}</td></tr>
                }
              </table>
            </li>
          } @empty {
            <li class="text-sm text-muted">No ledger entries yet.</li>
          }
        </ul>
        @if (ledgerTotal() > journals().length) {
          <button (click)="more()" class="mt-3 h-8 px-3 rounded-lg border border-border text-[13px]">Show more</button>
        }
      }
    </div>
  `,
})
export class OwnerPayoutDetailComponent implements OnInit {
  private readonly svc = inject(PayoutsService);
  /** Route param (withComponentInputBinding). */
  readonly ownerId = input.required<string>();

  readonly profile = signal<PayoutProfileDetail | null>(null);
  readonly profileMissing = signal(false);
  readonly profileError = signal<string | null>(null);
  readonly settlements = signal<OwnerSettlement[]>([]);
  readonly settlementsError = signal<string | null>(null);
  readonly journals = signal<LedgerJournal[]>([]);
  readonly ledgerTotal = signal(0);
  readonly ledgerError = signal<string | null>(null);
  private ledgerPage = 1;
  readonly hasMore = computed(() => this.ledgerTotal() > this.journals().length);

  ngOnInit(): void {
    const id = this.ownerId();
    this.svc.profile(id).subscribe({
      next: (p) => this.profile.set(p),
      error: (e) => (e?.status === 404 ? this.profileMissing.set(true) : this.profileError.set(apiErrorMessage(e, 'Could not load payout details.'))),
    });
    this.svc.settlements({ ownerId: id, limit: 100 }).subscribe({
      next: (r) => this.settlements.set(r.data ?? []),
      error: (e) => this.settlementsError.set(apiErrorMessage(e, 'Could not load this owner’s payments.')),
    });
    this.loadLedger();
  }

  more(): void { this.ledgerPage++; this.loadLedger(); }

  private loadLedger(): void {
    this.svc.ownerLedger(this.ownerId(), this.ledgerPage, 50).subscribe({
      next: (r) => { this.journals.update((j) => [...j, ...(r.data ?? [])]); this.ledgerTotal.set(r.meta?.total ?? 0); },
      error: (e) => this.ledgerError.set(apiErrorMessage(e, 'Could not load the ledger.')),
    });
  }

  cooling(until: string): boolean { return new Date(until).getTime() > Date.now(); }
  profileLabel(s: string): string { return label(PROFILE_STATUS, s); }
  statusLabel(s: string): string { return label(SETTLEMENT_STATUS, s); }
  blockerLabel(b: string): string { return label(BLOCKER, b); }
  categoryLabel(c: string): string { return label(CATEGORY, c); }
  eventLabel(e: string): string { return label(EVENT_TYPE, e); }
  accountLabel(a: string): string { return label(ACCOUNT, a); }
}
