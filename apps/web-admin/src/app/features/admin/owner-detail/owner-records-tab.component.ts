import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ApiResponse } from '../../../core/api/api.types';
import { AdminOwnersService, OwnerResidentRow } from '../../../core/data/admin-owners.service';
import { ApiBooking } from '../../../core/data/bookings.service';
import { ApiPayment } from '../../../core/data/payments.service';
import { apiErrorMessage } from '../../../core/http/api-error';
import { humanize, kycClass, kycLabel, rupees, statusClass } from './owner-ui';

const PAGE = 20;
type Kind = 'bookings' | 'residents' | 'payments';
const NOUN: Record<Kind, string> = { bookings: 'booking', residents: 'resident', payments: 'payment' };

/**
 * The owner's bookings, residents or payments — the platform's own lists,
 * narrowed server-side by `ownerId` (it narrows the caller's scope, never
 * widens it). Read-only here; the existing Bookings / Resident CRM / Finance
 * screens remain where each record is acted on.
 */
@Component({
  selector: 'os-owner-records-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink],
  template: `
    @if (loading()) {
      <div class="rounded-xl border border-border bg-panel p-8 text-center"><p class="text-sm text-muted">Loading {{ kind() }}…</p></div>
    } @else if (error(); as e) {
      <div class="rounded-xl border border-danger/40 bg-danger-subtle p-6 text-center" data-testid="records-error">
        <p class="text-sm text-content">{{ e }}</p>
        <button (click)="load()" class="mt-3 h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Try again</button>
      </div>
    } @else if (total() === 0) {
      <div class="rounded-xl border border-border bg-panel p-10 text-center" data-testid="records-empty">
        <p class="text-sm text-muted">No {{ kind() }} on this owner's properties yet.</p>
      </div>
    } @else {
      <div class="rounded-xl border border-border bg-panel overflow-x-auto" [attr.data-testid]="'records-' + kind()">
        <table class="w-full text-sm">
          @switch (kind()) {
            @case ('bookings') {
              <thead class="bg-canvas text-[11px] uppercase text-faint"><tr>
                <th class="text-left px-4 py-2.5">Booking</th><th class="text-left px-4 py-2.5">Resident</th>
                <th class="text-left px-4 py-2.5">Property · bed</th><th class="text-left px-4 py-2.5">Status</th>
                <th class="text-left px-4 py-2.5">Move-in</th><th class="text-right px-4 py-2.5">Rent</th>
              </tr></thead>
              <tbody>
                @for (b of bookings(); track b.id) {
                  <tr class="border-t border-border">
                    <td class="px-4 py-3 font-medium text-content">{{ b.bookingNumber ?? b.id.slice(0, 8) }}</td>
                    <td class="px-4 py-3 text-content">{{ b.tenantName ?? '—' }}</td>
                    <td class="px-4 py-3 text-muted">{{ b.propertyName ?? '—' }} · {{ b.roomNumber ? 'Room ' + b.roomNumber + ' · ' : '' }}{{ b.bedLabel ?? b.bedNumber ?? '' }}</td>
                    <td class="px-4 py-3"><span class="text-[11px] font-semibold px-2 py-0.5 rounded-full" [class]="statusClass(b.status)">{{ humanize(b.status) }}</span></td>
                    <td class="px-4 py-3 text-muted">{{ b.checkInDate ? (b.checkInDate | date: 'd MMM y') : '—' }}</td>
                    <td class="px-4 py-3 text-right text-content">{{ rupees(b.rentPaisa) }}</td>
                  </tr>
                }
              </tbody>
            }
            @case ('residents') {
              <thead class="bg-canvas text-[11px] uppercase text-faint"><tr>
                <th class="text-left px-4 py-2.5">Resident</th><th class="text-left px-4 py-2.5">KYC</th>
                <th class="text-left px-4 py-2.5">Current stay</th><th class="text-left px-4 py-2.5">Stays</th><th></th>
              </tr></thead>
              <tbody>
                @for (r of residents(); track r.tenantId) {
                  <tr class="border-t border-border">
                    <td class="px-4 py-3"><p class="font-medium text-content">{{ r.fullName || r.phone }}</p><p class="text-[12px] text-faint">{{ r.phone }}</p></td>
                    <td class="px-4 py-3"><span class="text-[11px] font-semibold px-2 py-0.5 rounded-full" [class]="kycClass(r.kycStatus)">{{ kycLabel(r.kycStatus) }}</span></td>
                    <td class="px-4 py-3 text-muted">
                      @if (r.currentBooking; as cb) { {{ cb.propertyName ?? '—' }} · {{ cb.bedLabel ?? cb.bedNumber ?? '' }} ({{ humanize(cb.status) }}) } @else { Past resident }
                    </td>
                    <td class="px-4 py-3 text-muted">{{ r.totalStays }}</td>
                    <td class="px-4 py-3 text-right"><a routerLink="/residents/crm" [queryParams]="{ id: r.tenantId }" class="text-[13px] text-accent font-medium">Open</a></td>
                  </tr>
                }
              </tbody>
            }
            @case ('payments') {
              <thead class="bg-canvas text-[11px] uppercase text-faint"><tr>
                <th class="text-left px-4 py-2.5">Payment</th><th class="text-left px-4 py-2.5">For</th>
                <th class="text-left px-4 py-2.5">Method</th><th class="text-left px-4 py-2.5">Status</th>
                <th class="text-left px-4 py-2.5">Paid</th><th class="text-right px-4 py-2.5">Amount</th>
              </tr></thead>
              <tbody>
                @for (p of payments(); track p.id) {
                  <tr class="border-t border-border">
                    <td class="px-4 py-3 font-medium text-content">{{ p.payment_number }}</td>
                    <td class="px-4 py-3 text-muted">{{ humanize(p.purpose) }}</td>
                    <td class="px-4 py-3 text-muted">{{ humanize(p.method) }}</td>
                    <td class="px-4 py-3"><span class="text-[11px] font-semibold px-2 py-0.5 rounded-full" [class]="statusClass(p.status)">{{ humanize(p.status) }}</span></td>
                    <td class="px-4 py-3 text-muted">{{ p.paid_at ? (p.paid_at | date: 'd MMM y') : '—' }}</td>
                    <td class="px-4 py-3 text-right text-content">{{ rupees(p.amount_paisa) }}</td>
                  </tr>
                }
              </tbody>
            }
          }
        </table>
      </div>
      <div class="flex items-center justify-between mt-3">
        <p class="text-[13px] text-muted" data-testid="records-count">{{ total() }} {{ noun() }}{{ total() === 1 ? '' : 's' }} · page {{ page() }} of {{ pages() }}</p>
        <div class="flex gap-2">
          <button (click)="go(page() - 1)" [disabled]="page() <= 1" class="h-9 px-3 rounded-lg border border-border text-[13px] text-content disabled:opacity-40">Previous</button>
          <button (click)="go(page() + 1)" [disabled]="page() >= pages()" class="h-9 px-3 rounded-lg border border-border text-[13px] text-content disabled:opacity-40">Next</button>
        </div>
      </div>
    }
  `,
})
export class OwnerRecordsTabComponent {
  private readonly svc = inject(AdminOwnersService);

  readonly kind = input.required<Kind>();
  readonly ownerId = input.required<string>();

  protected readonly humanize = humanize;
  protected readonly statusClass = statusClass;
  protected readonly kycLabel = kycLabel;
  protected readonly kycClass = kycClass;
  protected readonly rupees = rupees;

  readonly bookings = signal<ApiBooking[]>([]);
  readonly residents = signal<OwnerResidentRow[]>([]);
  readonly payments = signal<ApiPayment[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE)));
  readonly noun = computed(() => NOUN[this.kind()]);

  constructor() {
    // Re-query when the kind or owner changes — and only then (paging calls load itself).
    effect(() => { this.kind(); this.ownerId(); untracked(() => { this.page.set(1); this.load(); }); });
  }

  go(p: number): void {
    if (p < 1 || p > this.pages()) return;
    this.page.set(p);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    const id = this.ownerId(), page = this.page();
    const done = <T>(set: (rows: T[]) => void) => ({
      next: (r: ApiResponse<T[]>) => { set(r.data ?? []); this.total.set(r.meta?.total ?? (r.data?.length ?? 0)); this.loading.set(false); },
      error: (e: unknown) => { this.error.set(apiErrorMessage(e, `Could not load ${this.kind()}.`)); this.loading.set(false); },
    });
    switch (this.kind()) {
      case 'bookings': this.svc.bookings(id, page, PAGE).subscribe(done<ApiBooking>((r) => this.bookings.set(r))); break;
      case 'residents': this.svc.residents(id, page, PAGE).subscribe(done<OwnerResidentRow>((r) => this.residents.set(r))); break;
      case 'payments': this.svc.payments(id, page, PAGE).subscribe(done<ApiPayment>((r) => this.payments.set(r))); break;
    }
  }
}
