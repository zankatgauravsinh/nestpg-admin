import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  LedgerPassResult, OwnerBalance, OwnerSettlement, PayoutException, PayoutsService, RailOverview,
} from '../../../core/data/payouts.service';
import { apiErrorMessage } from '../../../core/http/api-error';
import { IconComponent } from '../../../shared/components/icon.component';
import { InrPipe } from '../../../shared/pipes/inr.pipe';
import {
  BLOCKER, CATEGORY, EXCEPTION_TYPE, PROFILE_STATUS, RAIL_BLOCKER, RAIL_MODE, RELEASE_RULE, SETTLEMENT_STATUS, SETTLEMENT_TONE, LIABLE_PARTY, label, pct,
} from './payout-labels';

type Tab = 'owners' | 'settlements' | 'exceptions';
const STATUS_FILTERS = ['', 'PAYMENT_CAPTURED', 'TRANSFER_ON_HOLD', 'ELIGIBLE_FOR_RELEASE', 'RELEASE_REQUESTED', 'SETTLEMENT_PROCESSED', 'SETTLEMENT_FAILED', 'RECONCILIATION_REQUIRED', 'REVERSED'];
const PAGE = 25;

/**
 * Owner payouts (Super / Ops / Finance — FINANCIAL_OPERATIONS).
 *
 * Phase 1 is a SHADOW ledger: every online payment is split into the owner's
 * share, Zurapo's commission and the taxes, and each split waits for its release
 * rule. Phase 3 adds the payout rail (Razorpay Route): when it is on, the owner's
 * share is transferred on hold and released by the same rules. This page is where Finance sees what each
 * owner is owed, why money is held, and what needs a human.
 *
 * Loading, empty and error are distinct: a failed read is never "nothing owed".
 */
@Component({
  selector: 'os-owner-payouts',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, IconComponent, InrPipe],
  template: `
    <div class="p-4 sm:p-6 max-w-[1400px] mx-auto">
      <header class="mb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p class="text-[11px] font-semibold tracking-wider text-accent uppercase">Finance</p>
          <h1 class="text-2xl font-bold text-content">Owner payouts</h1>
          <p class="text-sm text-muted mt-1 max-w-3xl">
            What each owner is owed from online payments, after Zurapo’s commission and taxes, and when it can be released.
          </p>
        </div>
        <div class="flex items-center gap-2">
          <a routerLink="/finance/payout-verification" class="h-9 px-3 inline-flex items-center rounded-lg border border-border bg-panel text-[13px] text-content">Verification</a>
          <a routerLink="/finance/tax-documents" data-testid="link-tax-documents" class="h-9 px-3 inline-flex items-center rounded-lg border border-border bg-panel text-[13px] text-content">Tax documents</a>
          <a routerLink="/finance/payout-settings" class="h-9 px-3 inline-flex items-center rounded-lg border border-border bg-panel text-[13px] text-content">Rates</a>
          <button (click)="runPass()" [disabled]="running()" data-testid="run-ledger"
                  class="h-9 px-4 rounded-lg bg-accent text-white text-[13px] font-semibold disabled:opacity-60">
            {{ running() ? 'Updating…' : 'Update now' }}
          </button>
        </div>
      </header>

      @if (railOn(); as r) {
        <div data-testid="rail-banner" class="mb-4 rounded-xl border border-accent/40 bg-panel p-3 flex gap-2 items-start">
          <os-icon name="info" [size]="18" />
          <div class="text-[13px] text-content">
            <p><span class="font-semibold">Transfers: {{ railModeLabel(r.effectiveMode) }}.</span>
              Owners’ shares of payments made from {{ r.cutoverAt | date: 'd MMM y, h:mm a' }} are transferred on hold and released by the release rules.
              @if (r.effectiveMode === 'STUB') { No real money moves — this is the local Razorpay stand-in. }
            </p>
            <p class="mt-1 text-muted" data-testid="rail-totals">
              On hold {{ r.heldPaisa | inr: 'exact' }} · released {{ r.releasedPaisa | inr: 'exact' }} · paid to banks {{ r.settledPaisa | inr: 'exact' }}
              @if (r.failedReversalPaisa > 0) { · <span class="text-danger">{{ r.failedReversalPaisa | inr: 'exact' }} to recover from owners</span> }
            </p>
          </div>
        </div>
      } @else {
        <div data-testid="shadow-banner" class="mb-4 rounded-xl border border-warning/40 bg-warning-subtle p-3 flex gap-2 items-start">
          <os-icon name="info" [size]="18" />
          <div class="text-[13px] text-content">
            <p>
              <span class="font-semibold">Record only — no money is moved.</span>
              Transfers to owners stay off until Razorpay approves the marketplace set-up and the CA signs off the tax rates.
              The ledger updates itself every 5 minutes.
            </p>
            @if (rail()?.blockers?.length) {
              <p class="mt-1 text-muted" data-testid="rail-blockers">Transfers were requested ({{ rail()!.requestedMode }}) but are off:
                {{ railBlockers() }}.</p>
            }
          </div>
        </div>
      }

      @if (passResult(); as r) {
        <p data-testid="run-result" class="mb-3 text-[13px] text-muted">
          Updated: {{ r.discovered }} new payment{{ r.discovered === 1 ? '' : 's' }}, {{ r.captured }} split, {{ r.refunds }} refund{{ r.refunds === 1 ? '' : 's' }},
          {{ r.reclassified }} cancellation{{ r.reclassified === 1 ? '' : 's' }}, {{ r.releaseUpdates }} release change{{ r.releaseUpdates === 1 ? '' : 's' }};
          {{ r.held }} still waiting for setup.
          @if (r.taxDocuments; as t) {
            Tax documents: {{ t.supplyDocs }} invoice{{ t.supplyDocs === 1 ? '' : 's' }}, {{ t.creditNotes }} credit note{{ t.creditNotes === 1 ? '' : 's' }}, {{ t.commissionDocs }} commission.
          }
          @if (r.rail; as x) {
            @if (x.mode !== 'OFF') {
              <span data-testid="run-rail">Transfers: {{ x.transfersCreated }} made, {{ x.released }} released, {{ x.settled }} paid out,
                {{ x.reversals }} pulled back{{ x.transfersFailed || x.reversalsFailed ? ', ' + (x.transfersFailed + x.reversalsFailed) + ' failed' : '' }};
                {{ x.accountsActivated }} linked account{{ x.accountsActivated === 1 ? '' : 's' }} activated{{ x.accountsNeedingAction ? ', ' + x.accountsNeedingAction + ' need action' : '' }}.</span>
            }
          }
        </p>
      }
      @if (runError(); as e) { <p class="mb-3 text-sm text-danger" data-testid="run-error">{{ e }}</p> }

      <nav class="flex gap-1 border-b border-border mb-4" role="tablist">
        @for (t of tabs; track t.id) {
          <button role="tab" [attr.aria-selected]="tab() === t.id" (click)="select(t.id)" [attr.data-testid]="'tab-' + t.id"
                  [class]="'px-3 py-2 text-[13px] font-medium -mb-px border-b-2 ' + (tab() === t.id ? 'border-accent text-content' : 'border-transparent text-muted')">
            {{ t.label }}
            @if (t.id === 'exceptions' && exceptions()?.length) {
              <span class="ml-1 rounded-full bg-danger text-white text-[11px] px-1.5">{{ exceptions()!.length }}</span>
            }
          </button>
        }
      </nav>

      <!-- ═══ Owners ═══ -->
      @if (tab() === 'owners') {
        @if (ownersLoading()) {
          <p class="rounded-xl border border-border bg-panel p-8 text-center text-sm text-muted" data-testid="owners-loading">Loading owner balances…</p>
        } @else if (ownersError(); as err) {
          <div class="rounded-xl border border-danger/40 bg-danger-subtle p-6 text-center" data-testid="owners-error">
            <p class="text-sm font-semibold text-content">Couldn’t load owner balances.</p>
            <p class="text-sm text-muted">{{ err }}</p>
            <button (click)="loadOwners()" class="mt-3 h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Try again</button>
          </div>
        } @else {
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            <div class="rounded-xl border border-border bg-panel p-4" data-testid="tile-on-hold">
              <p class="text-[11px] uppercase text-faint">On hold</p>
              <p class="text-2xl font-bold text-content">{{ totals().onHold | inr: 'exact' }}</p>
            </div>
            <div class="rounded-xl border border-border bg-panel p-4" data-testid="tile-eligible">
              <p class="text-[11px] uppercase text-faint">Ready to release</p>
              <p class="text-2xl font-bold text-content">{{ totals().eligible | inr: 'exact' }}</p>
            </div>
            <div [class]="'rounded-xl border p-4 ' + (totals().recoverable ? 'border-warning/40 bg-warning-subtle' : 'border-border bg-panel')" data-testid="tile-recoverable">
              <p class="text-[11px] uppercase text-faint">To recover from owners</p>
              <p class="text-2xl font-bold text-content">{{ totals().recoverable | inr: 'exact' }}</p>
            </div>
            <div [class]="'rounded-xl border p-4 ' + (totals().awaiting ? 'border-warning/40 bg-warning-subtle' : 'border-border bg-panel')" data-testid="tile-awaiting">
              <p class="text-[11px] uppercase text-faint">Payments waiting for owner setup</p>
              <p class="text-2xl font-bold text-content">{{ totals().awaiting }}</p>
            </div>
          </div>
          @if (!owners().length) {
            <p class="rounded-xl border border-border bg-panel p-6 text-sm text-muted" data-testid="owners-empty">No online payments have reached the ledger yet.</p>
          } @else {
            <div class="rounded-xl border border-border bg-panel overflow-x-auto">
              <table class="w-full text-[13px]" data-testid="owners-table">
                <thead>
                  <tr class="text-left text-[11px] uppercase text-faint">
                    <th class="px-4 py-2 font-medium">Owner</th>
                    <th class="px-4 py-2 font-medium">Payout details</th>
                    <th class="px-4 py-2 font-medium text-right">On hold</th>
                    <th class="px-4 py-2 font-medium text-right">Ready</th>
                    <th class="px-4 py-2 font-medium text-right">To recover</th>
                    <th class="px-4 py-2 font-medium text-right">Waiting / review</th>
                  </tr>
                </thead>
                <tbody>
                  @for (o of owners(); track o.ownerId) {
                    <tr class="border-t border-border">
                      <td class="px-4 py-2">
                        <a [routerLink]="['/finance/owner-payouts', o.ownerId]" class="font-semibold text-accent">{{ o.ownerName || o.phone }}</a>
                        <p class="text-faint">{{ o.settlementCount }} payment{{ o.settlementCount === 1 ? '' : 's' }}</p>
                      </td>
                      <td class="px-4 py-2">
                        <span [class]="'rounded-full px-2 py-0.5 text-[11px] font-medium ' + profileTone(o.payoutProfileStatus)">{{ profileLabel(o.payoutProfileStatus) }}</span>
                        @if (coolingActive(o.coolingUntil)) { <p class="text-[11px] text-warning mt-1">Bank change pause until {{ o.coolingUntil | date: 'd MMM, h:mm a' }}</p> }
                      </td>
                      <td class="px-4 py-2 text-right whitespace-nowrap">{{ o.onHoldPaisa | inr: 'exact' }}</td>
                      <td class="px-4 py-2 text-right whitespace-nowrap font-semibold">{{ o.eligiblePaisa | inr: 'exact' }}</td>
                      <td class="px-4 py-2 text-right whitespace-nowrap" [class.text-warning]="o.recoverablePaisa > 0">{{ o.recoverablePaisa | inr: 'exact' }}</td>
                      <td class="px-4 py-2 text-right whitespace-nowrap">
                        {{ o.awaitingBreakdownCount }}
                        @if (o.needsReviewCount) { <span class="text-danger"> · {{ o.needsReviewCount }} review</span> }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        }
      }

      <!-- ═══ Settlements ═══ -->
      @if (tab() === 'settlements') {
        <div class="flex flex-wrap gap-2 mb-3" data-testid="status-filters">
          @for (s of statusFilters; track s) {
            <button (click)="filter(s)"
                    [class]="'h-8 px-3 rounded-full border text-[12px] ' + (status() === s ? 'border-accent bg-accent-subtle text-content' : 'border-border bg-panel text-muted')">
              {{ s ? statusLabel(s) : 'All' }}
            </button>
          }
        </div>
        @if (settlementsLoading()) {
          <p class="rounded-xl border border-border bg-panel p-8 text-center text-sm text-muted">Loading payments…</p>
        } @else if (settlementsError(); as err) {
          <div class="rounded-xl border border-danger/40 bg-danger-subtle p-6 text-center" data-testid="settlements-error">
            <p class="text-sm font-semibold text-content">Couldn’t load the payments.</p>
            <p class="text-sm text-muted">{{ err }}</p>
            <button (click)="loadSettlements()" class="mt-3 h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Try again</button>
          </div>
        } @else if (!settlements().length) {
          <p class="rounded-xl border border-border bg-panel p-6 text-sm text-muted" data-testid="settlements-empty">No payments match.</p>
        } @else {
          <div class="rounded-xl border border-border bg-panel overflow-x-auto">
            <table class="w-full text-[13px]" data-testid="settlements-table">
              <thead>
                <tr class="text-left text-[11px] uppercase text-faint">
                  <th class="px-4 py-2 font-medium">Payment</th>
                  <th class="px-4 py-2 font-medium">Property · booking</th>
                  <th class="px-4 py-2 font-medium text-right">Paid</th>
                  <th class="px-4 py-2 font-medium text-right">Commission</th>
                  <th class="px-4 py-2 font-medium text-right">Owner balance</th>
                  <th class="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                @for (s of settlements(); track s.id) {
                  <tr class="border-t border-border cursor-pointer hover:bg-canvas" (click)="toggle(s.id)" [attr.data-testid]="'settlement-' + s.id">
                    <td class="px-4 py-2 whitespace-nowrap">
                      <span class="font-semibold text-content">{{ s.paymentNumber }}</span>
                      <p class="text-faint">{{ s.paidAt | date: 'd MMM y' }} · {{ categoryLabel(s.category) }}</p>
                    </td>
                    <td class="px-4 py-2 text-muted">{{ s.propertyName }} @if (s.bookingNumber) { · {{ s.bookingNumber }} }</td>
                    <td class="px-4 py-2 text-right whitespace-nowrap">{{ s.grossPaisa | inr: 'exact' }}</td>
                    <td class="px-4 py-2 text-right whitespace-nowrap">{{ s.commissionPaisa === null ? '—' : (s.commissionPaisa | inr: 'exact') }}</td>
                    <td class="px-4 py-2 text-right whitespace-nowrap font-semibold">{{ s.ownerNetPaisa === null ? '—' : (s.ownerBalancePaisa | inr: 'exact') }}</td>
                    <td class="px-4 py-2">
                      <span [class]="'rounded-full px-2 py-0.5 text-[11px] font-medium ' + tone(s.status)">{{ statusLabel(s.status) }}</span>
                      @if (s.blockers.length) { <p class="text-[11px] text-muted mt-1">{{ blockerLabel(s.blockers[0]) }}@if (s.blockers.length > 1) { +{{ s.blockers.length - 1 }} }</p> }
                    </td>
                  </tr>
                  @if (open() === s.id) {
                    <tr class="border-t border-border bg-canvas" [attr.data-testid]="'breakdown-' + s.id">
                      <td colspan="6" class="px-4 py-3">
                        <div class="grid sm:grid-cols-2 gap-4">
                          <dl class="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-[13px]">
                            <dt class="text-muted">Paid by the resident (incl. GST)</dt><dd class="text-right">{{ s.grossPaisa | inr: 'exact' }}</dd>
                            @if (s.ownerNetPaisa !== null) {
                              <dt class="text-muted">Taxable value</dt><dd class="text-right">{{ s.taxablePaisa! | inr: 'exact' }}</dd>
                              <dt class="text-muted">Accommodation GST · {{ liableLabel(s.gstLiableParty) }}</dt><dd class="text-right">{{ s.gstPaisa! | inr: 'exact' }}</dd>
                              <dt class="text-muted">Zurapo commission ({{ pct(s.commissionBps) }})</dt><dd class="text-right">− {{ s.commissionPaisa! | inr: 'exact' }}</dd>
                              <dt class="text-muted">GST on commission</dt><dd class="text-right">− {{ s.commissionGstPaisa! | inr: 'exact' }}</dd>
                              <dt class="text-muted">GST TCS</dt><dd class="text-right">− {{ s.tcsPaisa! | inr: 'exact' }}</dd>
                              <dt class="text-muted">TDS</dt><dd class="text-right">− {{ s.tdsPaisa! | inr: 'exact' }}</dd>
                              @if (s.operatorGstPaisa) { <dt class="text-muted">GST paid by Zurapo (s.9(5))</dt><dd class="text-right">− {{ s.operatorGstPaisa | inr: 'exact' }}</dd> }
                              <dt [class]="changed(s) ? 'text-muted' : 'font-semibold text-content'">Owner’s share{{ changed(s) ? ' at payment' : '' }}</dt>
                              <dd [class]="'text-right ' + (changed(s) ? '' : 'font-semibold')">{{ s.ownerNetPaisa | inr: 'exact' }}</dd>
                            } @else {
                              <dt class="text-muted col-span-2">Not split yet — the owner’s payout details or the property’s GST type are not confirmed.</dt>
                            }
                            @if (s.refundedGrossPaisa) { <dt class="text-muted">Refunded to the resident</dt><dd class="text-right">{{ s.refundedGrossPaisa | inr: 'exact' }}</dd> }
                            @if (s.recoverablePaisa) { <dt class="text-warning">To recover from the owner</dt><dd class="text-right text-warning">{{ s.recoverablePaisa | inr: 'exact' }}</dd> }
                            @if (s.retainedCategory) { <dt class="text-muted">Kept after cancellation</dt><dd class="text-right">{{ categoryLabel(s.retainedCategory) }} (no commission)</dd> }
                            @if (changed(s) && s.ownerNetPaisa !== null) {
                              <dt class="font-semibold text-content" data-testid="balance-now">Owner balance now</dt><dd class="text-right font-semibold">{{ s.ownerBalancePaisa | inr: 'exact' }}</dd>
                            }
                          </dl>
                          <div class="text-[13px] space-y-1">
                            <p><span class="text-muted">Release rule:</span> {{ ruleLabel(s.releaseRule) }}</p>
                            @if (s.eligibleAt) { <p><span class="text-muted">Earliest release:</span> {{ s.eligibleAt | date: 'd MMM y, h:mm a' }}</p> }
                            @if (s.blockers.length) {
                              <p class="text-muted">Waiting for:</p>
                              <ul class="list-disc pl-5">@for (b of s.blockers; track b) { <li>{{ blockerLabel(b) }}</li> }</ul>
                            }
                            <p><span class="text-muted">Transfer:</span> {{ s.transfer.gatewayTransferId || 'Not created (payouts are off)' }}</p>
                            <a [routerLink]="['/finance/owner-payouts', s.ownerId]" class="text-accent font-medium">Owner ledger →</a>
                          </div>
                        </div>
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
          <div class="flex items-center justify-between mt-3 text-[13px] text-muted">
            <span>{{ total() }} payment{{ total() === 1 ? '' : 's' }}</span>
            <div class="flex gap-2">
              <button (click)="go(page() - 1)" [disabled]="page() <= 1" class="h-8 px-3 rounded-lg border border-border disabled:opacity-40">Previous</button>
              <span class="self-center">Page {{ page() }} of {{ pages() }}</span>
              <button (click)="go(page() + 1)" [disabled]="page() >= pages()" class="h-8 px-3 rounded-lg border border-border disabled:opacity-40">Next</button>
            </div>
          </div>
        }
      }

      <!-- ═══ Exceptions ═══ -->
      @if (tab() === 'exceptions') {
        @if (exceptionsError(); as err) {
          <div class="rounded-xl border border-danger/40 bg-danger-subtle p-6 text-center" data-testid="exceptions-error">
            <p class="text-sm font-semibold text-content">Couldn’t run the reconciliation checks.</p>
            <p class="text-sm text-muted">{{ err }}</p>
            <button (click)="loadExceptions()" class="mt-3 h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Try again</button>
          </div>
        } @else if (exceptions() === null) {
          <p class="rounded-xl border border-border bg-panel p-8 text-center text-sm text-muted">Running the reconciliation checks…</p>
        } @else if (!exceptions()!.length) {
          <p class="rounded-xl border border-success/40 bg-success-subtle p-6 text-sm text-content" data-testid="exceptions-none">
            All clear: every ledger entry balances, and every payment and refund is in the ledger.
          </p>
        } @else {
          <ul class="rounded-xl border border-border bg-panel divide-y divide-border" data-testid="exceptions-list">
            @for (e of exceptions(); track e.type + e.ref) {
              <li class="p-4">
                <p class="text-[13px] font-semibold text-content">{{ exceptionLabel(e.type) }}</p>
                <p class="text-[12px] text-muted font-mono break-all">{{ e.ref }} · {{ detailText(e.detail) }}</p>
              </li>
            }
          </ul>
        }
      }
    </div>
  `,
})
export class OwnerPayoutsComponent {
  private readonly svc = inject(PayoutsService);

  readonly tabs: { id: Tab; label: string }[] = [
    { id: 'owners', label: 'Owners' }, { id: 'settlements', label: 'Payments' }, { id: 'exceptions', label: 'Exceptions' },
  ];
  readonly statusFilters = STATUS_FILTERS;
  readonly tab = signal<Tab>('owners');

  readonly owners = signal<OwnerBalance[]>([]);
  readonly ownersLoading = signal(true);
  readonly ownersError = signal<string | null>(null);

  readonly settlements = signal<OwnerSettlement[]>([]);
  readonly settlementsLoading = signal(false);
  readonly settlementsError = signal<string | null>(null);
  readonly status = signal('');
  readonly page = signal(1);
  readonly total = signal(0);
  readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE)));
  readonly open = signal<string | null>(null);

  readonly exceptions = signal<PayoutException[] | null>(null);
  readonly exceptionsError = signal<string | null>(null);

  readonly running = signal(false);
  readonly runError = signal<string | null>(null);
  readonly passResult = signal<LedgerPassResult | null>(null);
  /** Phase 3: the payout rail. Unknown (null) or OFF → the record-only banner. */
  readonly rail = signal<RailOverview | null>(null);
  readonly railOn = computed(() => { const r = this.rail(); return r && r.effectiveMode !== 'OFF' ? r : null; });
  readonly railBlockers = computed(() => (this.rail()?.blockers ?? []).map((b) => label(RAIL_BLOCKER, b)).join('; '));

  readonly totals = computed(() => this.owners().reduce(
    (t, o) => ({ onHold: t.onHold + o.onHoldPaisa, eligible: t.eligible + o.eligiblePaisa, recoverable: t.recoverable + o.recoverablePaisa, awaiting: t.awaiting + o.awaitingBreakdownCount }),
    { onHold: 0, eligible: 0, recoverable: 0, awaiting: 0 }));

  readonly pct = pct;

  constructor() {
    this.loadOwners();
    this.loadExceptions();
    this.loadRail();
  }

  loadRail(): void {
    // A failed read keeps the record-only banner: it never claims money is moving.
    this.svc.rail().subscribe({ next: (r) => this.rail.set(r), error: () => this.rail.set(null) });
  }

  select(t: Tab): void {
    this.tab.set(t);
    if (t === 'settlements' && !this.settlements().length && !this.settlementsLoading()) this.loadSettlements();
  }

  loadOwners(): void {
    this.ownersLoading.set(true); this.ownersError.set(null);
    this.svc.owners().subscribe({
      next: (o) => { this.owners.set(o); this.ownersLoading.set(false); },
      error: (e) => { this.ownersError.set(apiErrorMessage(e, 'Could not load owner balances.')); this.ownersLoading.set(false); },
    });
  }

  loadSettlements(): void {
    this.settlementsLoading.set(true); this.settlementsError.set(null);
    this.svc.settlements({ status: this.status() || undefined, page: this.page(), limit: PAGE }).subscribe({
      next: (r) => { this.settlements.set(r.data ?? []); this.total.set(r.meta?.total ?? 0); this.settlementsLoading.set(false); },
      error: (e) => { this.settlementsError.set(apiErrorMessage(e, 'Could not load the payments.')); this.settlementsLoading.set(false); },
    });
  }

  loadExceptions(): void {
    this.exceptions.set(null); this.exceptionsError.set(null);
    this.svc.exceptions().subscribe({
      next: (x) => this.exceptions.set(x),
      error: (e) => this.exceptionsError.set(apiErrorMessage(e, 'Could not run the reconciliation checks.')),
    });
  }

  filter(s: string): void { this.status.set(s); this.page.set(1); this.loadSettlements(); }
  go(p: number): void { this.page.set(p); this.loadSettlements(); }
  toggle(id: string): void { this.open.set(this.open() === id ? null : id); }

  runPass(): void {
    this.running.set(true); this.runError.set(null);
    this.svc.runLedger().subscribe({
      next: (r) => {
        this.running.set(false); this.passResult.set(r);
        this.loadOwners(); this.loadExceptions(); this.loadRail();
        if (this.tab() === 'settlements') this.loadSettlements();
      },
      error: (e) => { this.running.set(false); this.runError.set(apiErrorMessage(e, 'Could not update the ledger.')); },
    });
  }

  /** Refunded or reclassified since the payment: the split shown is the one at payment time. */
  changed(s: OwnerSettlement): boolean { return s.refundedGrossPaisa > 0 || !!s.retainedCategory || s.recoverablePaisa > 0; }
  coolingActive(until: string | null): boolean { return !!until && new Date(until).getTime() > Date.now(); }
  statusLabel(s: string): string { return label(SETTLEMENT_STATUS, s); }
  tone(s: string): string {
    const t = SETTLEMENT_TONE[s] ?? 'neutral';
    return t === 'success' ? 'bg-success-subtle text-success' : t === 'warning' ? 'bg-warning-subtle text-warning' : t === 'danger' ? 'bg-danger-subtle text-danger' : 'bg-canvas text-muted';
  }
  profileLabel(s: string): string { return label(PROFILE_STATUS, s); }
  profileTone(s: string): string {
    return s === 'VERIFIED' ? 'bg-success-subtle text-success' : s === 'SUBMITTED' ? 'bg-warning-subtle text-warning' : 'bg-danger-subtle text-danger';
  }
  blockerLabel(b: string): string { return label(BLOCKER, b); }
  ruleLabel(r: string | null): string { return label(RELEASE_RULE, r); }
  categoryLabel(c: string): string { return label(CATEGORY, c); }
  liableLabel(p: string | null): string { return label(LIABLE_PARTY, p); }
  exceptionLabel(t: string): string { return label(EXCEPTION_TYPE, t); }
  railModeLabel(m: string): string { return label(RAIL_MODE, m); }
  detailText(d: Record<string, unknown>): string {
    return Object.entries(d).filter(([k]) => k !== 'id').map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' · ');
  }
}
