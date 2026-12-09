import { ChangeDetectionStrategy, Component, computed, inject, input, signal, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  LedgerJournal, LinkedAccount, OwnerSettlement, OwnerTransfer, PayoutProfileDetail, PayoutsService, RailOverview,
} from '../../../core/data/payouts.service';
import { apiErrorMessage } from '../../../core/http/api-error';
import { InrPipe } from '../../../shared/pipes/inr.pipe';
import {
  ACCOUNT, BLOCKER, CATEGORY, EVENT_TYPE, LINKED_ACCOUNT_STATUS, PROFILE_STATUS, RAIL_MODE, REVERSAL_PHASE, REVERSAL_STATUS,
  SETTLEMENT_STATUS, TRANSFER_STATUS, label,
} from './payout-labels';

/**
 * One owner's payouts (FINANCIAL_OPERATIONS): payout details, every payment's
 * split, and the ledger journals behind them — each journal balances to zero.
 */
@Component({
  selector: 'os-owner-payout-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, FormsModule, InrPipe],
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

      @if (railOn()) {
        <section class="rounded-xl border border-border bg-panel p-4 mb-4" data-testid="linked-account">
          <h2 class="text-[13px] font-semibold text-content mb-1">Razorpay linked account <span class="text-faint font-normal">· {{ railModeLabel(rail()!.effectiveMode) }}</span></h2>
          @if (linkedAccountError(); as e) {
            <p class="text-sm text-danger">{{ e }}</p>
          } @else if (linkedAccount(); as la) {
            <div class="flex flex-wrap gap-x-8 gap-y-1 text-[13px]">
              <p><span class="text-muted">Status:</span> <span class="font-semibold" data-testid="la-status">{{ laLabel(la.status) }}</span></p>
              <p><span class="text-muted">Account:</span> <span class="font-mono">{{ la.accountId || '—' }}</span></p>
              <p><span class="text-muted">Settles to:</span> {{ la.bankLast4 ? '••••' + la.bankLast4 : '—' }}</p>
              @if (la.activatedAt) { <p><span class="text-muted">Active since</span> {{ la.activatedAt | date: 'd MMM y' }}</p> }
            </div>
            @if (la.lastError) { <p class="mt-1 text-[12px] text-danger" data-testid="la-error">{{ la.lastError }}</p> }
            @if (la.status === 'ACTION_REQUIRED' || la.status === 'CREATE_UNCERTAIN') {
              <div class="mt-3 flex flex-wrap items-end gap-2" data-testid="la-retry">
                @if (la.status === 'CREATE_UNCERTAIN') {
                  <label class="text-[12px] text-muted">If Razorpay’s dashboard shows the account, its id (acc_…):
                    <input [(ngModel)]="adoptId" name="adopt" placeholder="acc_…" data-testid="la-adopt"
                           class="mt-1 block h-8 w-56 rounded-lg border border-border bg-canvas px-2 text-[13px] font-mono" />
                  </label>
                }
                <button (click)="retryAccount()" [disabled]="laBusy()" data-testid="la-retry-btn"
                        class="h-8 px-3 rounded-lg bg-accent text-white text-[13px] font-semibold disabled:opacity-60">
                  {{ adoptId.trim() ? 'Use this account' : (la.status === 'CREATE_UNCERTAIN' ? 'Not there — create again' : 'Try again') }}
                </button>
              </div>
            }
          } @else if (linkedAccountLoaded()) {
            <p class="text-sm text-muted" data-testid="la-none">Not created yet — it is created once the payout details are verified and the owner’s KYC (with PAN) and e-mail are in place.</p>
          } @else {
            <p class="text-sm text-muted">Loading…</p>
          }
        </section>
      }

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
                  <td class="px-4 py-2">{{ statusLabel(s.status) }} @if (s.blockers.length) { <span class="text-faint">· {{ blockerLabel(s.blockers[0]) }}</span> }
                    @if (s.transfer.gatewayTransferId || s.transfer.failed) {
                      <button (click)="toggleTransfers(s.id)" [attr.data-testid]="'transfers-' + s.id" class="ml-2 text-[12px] text-accent">
                        {{ openTransfers() === s.id ? 'Hide transfers' : 'Transfers' }}</button>
                    }
                  </td>
                </tr>
                @if (openTransfers() === s.id) {
                  <tr class="border-t border-border bg-canvas"><td colspan="5" class="px-4 py-3" [attr.data-testid]="'transfer-list-' + s.id">
                    @if (transfersError(); as e) { <p class="text-danger">{{ e }}</p> }
                    @for (t of transfers(); track t.id) {
                      <div class="mb-2">
                        <p><span class="font-semibold">{{ transferLabel(t.status) }}</span> · {{ t.amountPaisa | inr: 'exact' }}
                          @if (t.reversedPaisa) { <span class="text-muted">(− {{ t.reversedPaisa | inr: 'exact' }} pulled back)</span> }
                          <span class="text-faint font-mono">· {{ t.gatewayTransferId || 'not confirmed yet' }} · {{ t.createdAt | date: 'd MMM, h:mm a' }}</span></p>
                        @if (t.error) { <p class="text-[12px] text-danger">{{ t.error }}@if (t.failureAcknowledgedAt) { <span class="text-faint"> · retry allowed {{ t.failureAcknowledgedAt | date: 'd MMM, h:mm a' }}</span> }</p> }
                        @for (rv of t.reversals; track rv.id) {
                          <p class="pl-4 text-[12px] text-muted">↩ {{ rv.amountPaisa | inr: 'exact' }} {{ phaseLabel(rv.phase) }} — {{ reversalLabel(rv.status) }}</p>
                        }
                      </div>
                    } @empty { @if (!transfersError()) { <p class="text-muted">Loading…</p> } }
                    @if (s.status === 'SETTLEMENT_FAILED') {
                      <button (click)="retryTransfer(s)" [disabled]="retrying()" data-testid="retry-transfer"
                              class="mt-1 h-8 px-3 rounded-lg bg-accent text-white text-[13px] font-semibold disabled:opacity-60">
                        Transfer again on the next update</button>
                      <p class="mt-1 text-[12px] text-faint">Check why it failed first (wrong bank details, account suspended). Failed transfers are never retried on their own.</p>
                    }
                    @if (retryError(); as e) { <p class="mt-1 text-[12px] text-danger">{{ e }}</p> }
                  </td></tr>
                }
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

  // Phase 3 — the payout rail (Razorpay Route). Shown only when transfers are on.
  readonly rail = signal<RailOverview | null>(null);
  readonly railOn = computed(() => (this.rail()?.effectiveMode ?? 'OFF') !== 'OFF');
  readonly linkedAccount = signal<LinkedAccount | null>(null);
  readonly linkedAccountLoaded = signal(false);
  readonly linkedAccountError = signal<string | null>(null);
  readonly laBusy = signal(false);
  adoptId = '';
  readonly openTransfers = signal<string | null>(null);
  readonly transfers = signal<OwnerTransfer[]>([]);
  readonly transfersError = signal<string | null>(null);
  readonly retrying = signal(false);
  readonly retryError = signal<string | null>(null);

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
    this.svc.rail().subscribe({
      next: (r) => { this.rail.set(r); if (r.effectiveMode !== 'OFF') this.loadLinkedAccount(); },
      error: () => this.rail.set(null),
    });
  }

  private loadLinkedAccount(): void {
    this.svc.linkedAccount(this.ownerId()).subscribe({
      next: (la) => { this.linkedAccount.set(la); this.linkedAccountLoaded.set(true); },
      error: (e) => this.linkedAccountError.set(apiErrorMessage(e, 'Could not load the linked account.')),
    });
  }

  retryAccount(): void {
    this.laBusy.set(true);
    this.svc.retryLinkedAccount(this.ownerId(), this.adoptId.trim() || undefined).subscribe({
      next: (la) => { this.laBusy.set(false); this.linkedAccount.set(la); this.adoptId = ''; },
      error: (e) => { this.laBusy.set(false); this.linkedAccountError.set(apiErrorMessage(e, 'Could not retry the linked account.')); },
    });
  }

  toggleTransfers(id: string): void {
    if (this.openTransfers() === id) { this.openTransfers.set(null); return; }
    this.openTransfers.set(id); this.transfers.set([]); this.transfersError.set(null); this.retryError.set(null);
    this.svc.settlementTransfers(id).subscribe({
      next: (t) => this.transfers.set(t),
      error: (e) => this.transfersError.set(apiErrorMessage(e, 'Could not load the transfers.')),
    });
  }

  retryTransfer(s: OwnerSettlement): void {
    this.retrying.set(true); this.retryError.set(null);
    this.svc.retryTransfer(s.id).subscribe({
      next: () => {
        this.retrying.set(false);
        this.settlements.update((list) => list.map((x) => (x.id === s.id ? { ...x, status: 'PAYMENT_CAPTURED', blockers: x.blockers.filter((b) => b !== 'TRANSFER_FAILED') } : x)));
        this.openTransfers.set(null);
      },
      error: (e) => { this.retrying.set(false); this.retryError.set(apiErrorMessage(e, 'Could not allow a retry.')); },
    });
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
  railModeLabel(m: string): string { return label(RAIL_MODE, m); }
  laLabel(s: string): string { return label(LINKED_ACCOUNT_STATUS, s); }
  transferLabel(s: string): string { return label(TRANSFER_STATUS, s); }
  phaseLabel(p: string): string { return label(REVERSAL_PHASE, p); }
  reversalLabel(s: string): string { return label(REVERSAL_STATUS, s); }
}
