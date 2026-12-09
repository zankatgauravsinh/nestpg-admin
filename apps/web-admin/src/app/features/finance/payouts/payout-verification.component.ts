import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  GstClassification, PayoutProfile, PayoutProfileDetail, PayoutsService, PropertyClassification,
} from '../../../core/data/payouts.service';
import { apiErrorMessage } from '../../../core/http/api-error';
import {
  BUSINESS_TYPE, CHANGE_TYPE, GST_CLASSIFICATION, GST_STATUS, PROFILE_STATUS, label,
} from './payout-labels';

type Tab = 'profiles' | 'gst';
const CLASSES: GstClassification[] = ['COMMERCIAL_LODGING', 'SHORT_STAY_LODGING', 'RESIDENTIAL_DWELLING'];

/**
 * Payout verification (FINANCIAL_OPERATIONS) — two queues that hold owner money:
 *
 *  - Payout details: an owner's legal name, GST status and bank account. Any change
 *    is re-verified here; the owner never verifies their own details (the server
 *    refuses), and a bank change starts a 72-hour pause once verified.
 *  - Property GST type: decides who pays the accommodation GST. An owner may
 *    propose it; payments are not split until staff confirm it here.
 */
@Component({
  selector: 'os-payout-verification',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, RouterLink],
  template: `
    <div class="p-4 sm:p-6 max-w-[1400px] mx-auto">
      <a routerLink="/finance/owner-payouts" class="text-[13px] text-accent">← Owner payouts</a>
      <header class="mt-2 mb-4">
        <p class="text-[11px] font-semibold tracking-wider text-accent uppercase">Finance</p>
        <h1 class="text-2xl font-bold text-content">Payout verification</h1>
        <p class="text-sm text-muted mt-1 max-w-3xl">An owner’s payments are held until their payout details are verified and each property’s GST type is confirmed.</p>
      </header>

      <nav class="flex gap-1 border-b border-border mb-4" role="tablist">
        <button role="tab" data-testid="tab-profiles" (click)="tab.set('profiles')" [attr.aria-selected]="tab() === 'profiles'"
                [class]="'px-3 py-2 text-[13px] font-medium -mb-px border-b-2 ' + (tab() === 'profiles' ? 'border-accent text-content' : 'border-transparent text-muted')">
          Payout details ({{ profiles().length }})
        </button>
        <button role="tab" data-testid="tab-gst" (click)="tab.set('gst')" [attr.aria-selected]="tab() === 'gst'"
                [class]="'px-3 py-2 text-[13px] font-medium -mb-px border-b-2 ' + (tab() === 'gst' ? 'border-accent text-content' : 'border-transparent text-muted')">
          Property GST type ({{ properties().length }})
        </button>
      </nav>

      @if (tab() === 'profiles') {
        @if (profilesError(); as e) {
          <div class="rounded-xl border border-danger/40 bg-danger-subtle p-6 text-center" data-testid="profiles-error">
            <p class="text-sm text-content">{{ e }}</p>
            <button (click)="loadProfiles()" class="mt-3 h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Try again</button>
          </div>
        } @else if (profilesLoading()) {
          <p class="rounded-xl border border-border bg-panel p-8 text-center text-sm text-muted">Loading…</p>
        } @else if (!profiles().length) {
          <p class="rounded-xl border border-border bg-panel p-6 text-sm text-muted" data-testid="profiles-empty">No payout details are waiting for verification.</p>
        } @else {
          <div class="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-4">
            <ul class="rounded-xl border border-border bg-panel divide-y divide-border self-start" data-testid="profiles-list">
              @for (p of profiles(); track p.id) {
                <li>
                  <button (click)="open(p)" [attr.data-testid]="'profile-' + p.ownerId"
                          [class]="'w-full text-left p-3 ' + (selected()?.ownerId === p.ownerId ? 'bg-accent-subtle' : '')">
                    <p class="text-[13px] font-semibold text-content">{{ p.legalName }}</p>
                    <p class="text-[12px] text-muted">{{ p.ownerName || p.ownerPhone }} · {{ changes(p.pendingChangeTypes) }}</p>
                    <p class="text-[11px] text-faint">Submitted {{ p.submittedAt | date: 'd MMM y, h:mm a' }}</p>
                  </button>
                </li>
              }
            </ul>

            <section class="rounded-xl border border-border bg-panel p-4" data-testid="profile-detail">
              @if (detailError(); as e) {
                <p class="text-sm text-danger">{{ e }}</p>
              } @else if (selected(); as d) {
                <h2 class="text-base font-semibold text-content">{{ d.legalName }}</h2>
                <p class="text-[12px] text-muted mb-3">{{ statusLabel(d.status) }} · changed: {{ changes(d.pendingChangeTypes) }}</p>
                @if (d.pendingChangeTypes.includes('BANK')) {
                  <p class="mb-3 rounded-lg border border-warning/40 bg-warning-subtle p-2 text-[12px] text-content" data-testid="bank-change-note">
                    Bank account changed: settlements pause for 72 hours after you verify. Confirm the change with the owner by phone first.
                  </p>
                }
                <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
                  <dt class="text-muted">Business type</dt><dd>{{ businessLabel(d.businessType) }}</dd>
                  <dt class="text-muted">GST</dt><dd>{{ gstStatusLabel(d.gstStatus) }}@if (d.gstin) { · <span class="font-mono">{{ d.gstin }}</span> }</dd>
                  <dt class="text-muted">Address</dt><dd>{{ d.addressLine1 }}@if (d.addressLine2) {, {{ d.addressLine2 }} }, {{ d.city }} {{ d.pincode }} (state {{ d.stateCode }})</dd>
                  <dt class="text-muted">Bank</dt><dd>{{ d.bankAccountHolder }} · {{ d.bankIfsc }} · ••••{{ d.bankAccountLast4 }}</dd>
                  <dt class="text-muted">KYC</dt><dd>{{ d.kyc.status }}@if (d.kyc.panName) { · PAN name “{{ d.kyc.panName }}” }</dd>
                </dl>
                <ul class="mt-3 space-y-1 text-[13px]" data-testid="name-checks">
                  <li [class]="d.nameMatchesPan ? 'text-success' : 'text-warning'">{{ d.nameMatchesPan ? '✓' : '!' }} Legal name {{ d.nameMatchesPan ? 'matches' : 'does not match' }} the PAN name</li>
                  <li [class]="d.holderMatchesPan ? 'text-success' : 'text-warning'">{{ d.holderMatchesPan ? '✓' : '!' }} Account holder {{ d.holderMatchesPan ? 'matches' : 'does not match' }} the PAN name</li>
                </ul>

                @if (d.status === 'SUBMITTED') {
                  <div class="mt-4 space-y-2">
                    <label class="block text-[12px] text-muted">Note (optional) or rejection reason
                      <textarea [(ngModel)]="note" rows="2" maxlength="500" data-testid="decision-note"
                                class="mt-1 w-full rounded-lg border border-border bg-canvas p-2 text-[13px] text-content"></textarea>
                    </label>
                    @if (actionError(); as e) { <p class="text-[13px] text-danger" data-testid="decision-error">{{ e }}</p> }
                    <div class="flex gap-2">
                      <button (click)="verify(d)" [disabled]="busy()" data-testid="verify"
                              class="h-9 px-4 rounded-lg bg-accent text-white text-[13px] font-semibold disabled:opacity-60">Verify</button>
                      <button (click)="reject(d)" [disabled]="busy() || note.trim().length < 3" data-testid="reject"
                              class="h-9 px-4 rounded-lg border border-danger/50 text-danger text-[13px] font-semibold disabled:opacity-40">Reject</button>
                    </div>
                  </div>
                }

                <h3 class="mt-5 text-[13px] font-semibold text-content">History</h3>
                <ul class="mt-1 space-y-1 text-[12px]" data-testid="profile-history">
                  @for (e of d.events; track $index) {
                    <li class="text-muted">{{ e.at | date: 'd MMM y, h:mm a' }} · {{ e.action }} by {{ e.actorSide === 'OWNER' ? 'owner' : 'Zurapo' }}
                      @if (e.changeTypes.length) { · {{ changes(e.changeTypes) }} } @if (e.note) { · “{{ e.note }}” }</li>
                  }
                </ul>
              } @else {
                <p class="text-sm text-muted">Select an owner to review their payout details.</p>
              }
            </section>
          </div>
        }
        @if (done(); as msg) { <p class="mt-3 text-[13px] text-success" data-testid="decision-done">{{ msg }}</p> }
      }

      @if (tab() === 'gst') {
        @if (propertiesError(); as e) {
          <div class="rounded-xl border border-danger/40 bg-danger-subtle p-6 text-center" data-testid="gst-error">
            <p class="text-sm text-content">{{ e }}</p>
            <button (click)="loadProperties()" class="mt-3 h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Try again</button>
          </div>
        } @else if (!properties().length) {
          <p class="rounded-xl border border-border bg-panel p-6 text-sm text-muted" data-testid="gst-empty">Every property’s GST type is confirmed.</p>
        } @else {
          <p class="text-[12px] text-faint mb-2">Commercial lodging: GST on the room (5 % up to ₹7,500 a day, 18 % above) — paid by the owner if registered, otherwise by Zurapo under s.9(5). Residential dwelling: exempt. Confirm with the CA when unsure.</p>
          <div class="rounded-xl border border-border bg-panel overflow-x-auto">
            <table class="w-full text-[13px]" data-testid="gst-table">
              <thead><tr class="text-left text-[11px] uppercase text-faint">
                <th class="px-4 py-2 font-medium">Property</th><th class="px-4 py-2 font-medium">Owner</th>
                <th class="px-4 py-2 font-medium">Owner proposed</th><th class="px-4 py-2 font-medium">Confirm as</th>
              </tr></thead>
              <tbody>
                @for (p of properties(); track p.propertyId) {
                  <tr class="border-t border-border" [attr.data-testid]="'gst-' + p.propertyId">
                    <td class="px-4 py-2"><span class="font-semibold text-content">{{ p.name }}</span><p class="text-faint">{{ p.city }} · {{ p.status }}</p></td>
                    <td class="px-4 py-2 text-muted">{{ p.ownerName || '—' }}@if (p.waitingSettlements) { <p class="text-warning text-[11px]">{{ p.waitingSettlements }} payment{{ p.waitingSettlements === 1 ? '' : 's' }} waiting</p> }</td>
                    <td class="px-4 py-2">{{ classLabel(p.classification) }}</td>
                    <td class="px-4 py-2">
                      <div class="flex gap-2 items-center">
                        <select [ngModel]="choice[p.propertyId] ?? (p.classification === 'UNCLASSIFIED' ? '' : p.classification)"
                                (ngModelChange)="choice[p.propertyId] = $event" [attr.data-testid]="'gst-select-' + p.propertyId"
                                class="h-8 rounded-lg border border-border bg-canvas px-2 text-[13px] text-content">
                          <option value="" disabled>Choose…</option>
                          @for (c of classes; track c) { <option [value]="c">{{ classLabel(c) }}</option> }
                        </select>
                        <button (click)="confirm(p)" [disabled]="busyProperty() === p.propertyId || !(choice[p.propertyId] ?? (p.classification === 'UNCLASSIFIED' ? '' : p.classification))"
                                [attr.data-testid]="'gst-confirm-' + p.propertyId"
                                class="h-8 px-3 rounded-lg bg-accent text-white text-[12px] font-semibold disabled:opacity-40">Confirm</button>
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (gstError(); as e) { <p class="mt-2 text-[13px] text-danger">{{ e }}</p> }
        }
      }
    </div>
  `,
})
export class PayoutVerificationComponent {
  private readonly svc = inject(PayoutsService);
  readonly classes = CLASSES;
  readonly tab = signal<Tab>('profiles');

  readonly profiles = signal<PayoutProfile[]>([]);
  readonly profilesLoading = signal(true);
  readonly profilesError = signal<string | null>(null);
  readonly selected = signal<PayoutProfileDetail | null>(null);
  readonly detailError = signal<string | null>(null);
  readonly busy = signal(false);
  readonly actionError = signal<string | null>(null);
  readonly done = signal<string | null>(null);
  note = '';

  readonly properties = signal<PropertyClassification[]>([]);
  readonly propertiesError = signal<string | null>(null);
  readonly busyProperty = signal<string | null>(null);
  readonly gstError = signal<string | null>(null);
  choice: Record<string, GstClassification> = {};

  constructor() { this.loadProfiles(); this.loadProperties(); }

  loadProfiles(): void {
    this.profilesLoading.set(true); this.profilesError.set(null);
    this.svc.profiles('SUBMITTED').subscribe({
      next: (p) => { this.profiles.set(p); this.profilesLoading.set(false); },
      error: (e) => { this.profilesError.set(apiErrorMessage(e, 'Could not load payout details waiting for verification.')); this.profilesLoading.set(false); },
    });
  }

  loadProperties(): void {
    this.propertiesError.set(null);
    this.svc.classifications(true).subscribe({
      next: (p) => this.properties.set(p),
      error: (e) => this.propertiesError.set(apiErrorMessage(e, 'Could not load properties waiting for a GST type.')),
    });
  }

  open(p: PayoutProfile): void {
    this.detailError.set(null); this.actionError.set(null); this.note = '';
    this.svc.profile(p.ownerId).subscribe({
      next: (d) => this.selected.set(d),
      error: (e) => this.detailError.set(apiErrorMessage(e, 'Could not load these payout details.')),
    });
  }

  verify(d: PayoutProfileDetail): void { this.decide(d, this.svc.verify(d.ownerId, this.note.trim() || undefined), 'verified'); }
  reject(d: PayoutProfileDetail): void { this.decide(d, this.svc.reject(d.ownerId, this.note.trim()), 'rejected'); }

  private decide(d: PayoutProfileDetail, call: ReturnType<PayoutsService['verify']>, verb: string): void {
    this.busy.set(true); this.actionError.set(null);
    call.subscribe({
      next: () => {
        this.busy.set(false); this.selected.set(null); this.note = '';
        this.done.set(`${d.legalName}: payout details ${verb}.`);
        this.loadProfiles();
      },
      error: (e) => { this.busy.set(false); this.actionError.set(apiErrorMessage(e, `Could not record the decision.`)); },
    });
  }

  confirm(p: PropertyClassification): void {
    const c = this.choice[p.propertyId] ?? (p.classification === 'UNCLASSIFIED' ? null : p.classification);
    if (!c) return;
    this.busyProperty.set(p.propertyId); this.gstError.set(null);
    this.svc.confirmClassification(p.propertyId, c).subscribe({
      next: () => { this.busyProperty.set(null); this.properties.update((list) => list.filter((x) => x.propertyId !== p.propertyId)); },
      error: (e) => { this.busyProperty.set(null); this.gstError.set(apiErrorMessage(e, 'Could not confirm the GST type.')); },
    });
  }

  changes(types: string[]): string { return types.map((t) => label(CHANGE_TYPE, t)).join(', ') || '—'; }
  statusLabel(s: string): string { return label(PROFILE_STATUS, s); }
  businessLabel(s: string): string { return label(BUSINESS_TYPE, s); }
  gstStatusLabel(s: string): string { return label(GST_STATUS, s); }
  classLabel(s: string): string { return label(GST_CLASSIFICATION, s); }
}
