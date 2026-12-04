import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { OwnerDetails } from '../../../core/data/admin-owners.service';
import { PropertiesService, ReviewQueueRow } from '../../../core/data/properties.service';
import { SessionStore } from '../../../core/auth/session.store';
import { apiErrorMessage } from '../../../core/http/api-error';
import { IconComponent } from '../../../shared/components/icon.component';
import { InrPipe } from '../../../shared/pipes/inr.pipe';
import { humanize, statusClass } from './owner-ui';

/**
 * The owner's properties (every status, via `/admin/properties?ownerId=`), with
 * the work an admin does for them: create, build out (workspace / inventory),
 * and SUBMIT FOR REVIEW on their behalf. The server applies the owner-KYC and
 * readiness gates to an admin submit exactly as to the owner's own, and the
 * listing still goes to the review queue — it never goes live from here.
 */
@Component({
  selector: 'os-owner-properties-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, IconComponent, InrPipe],
  template: `
    @let d = details();
    <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
      <p class="text-[13px] text-muted" data-testid="props-summary">
        @let c = counts();
        {{ c.total }} propert{{ c.total === 1 ? 'y' : 'ies' }} · {{ c.active }} live · {{ c.review }} in review · {{ c.draft }} draft
      </p>
      <a routerLink="/properties/new" [queryParams]="{ ownerId: d.owner.id }" data-testid="props-create"
         class="h-9 px-3 rounded-lg bg-accent text-white text-[13px] font-semibold inline-flex items-center gap-1">
        <os-icon name="add_home" [size]="16" /> Create property for this owner
      </a>
    </div>

    @if (!kycApproved()) {
      <div class="mb-4 rounded-lg border border-warning/40 bg-warning-subtle px-4 py-3 text-[13px] text-content" data-testid="props-kyc-note">
        @if (d.kyc.needsStaffConfirmation) {
          The PG this owner stays at approved their KYC, but listings need Zurapo’s own approval. Confirm it on the KYC tab, then submit.
        } @else {
          You can build this owner's listings now, but they can only be submitted for review once the owner's KYC is approved.
        }
      </div>
    }
    @if (toast(); as t) { <p class="mb-3 text-sm text-success" data-testid="props-toast">{{ t }}</p> }

    @if (loading()) {
      <div class="rounded-xl border border-border bg-panel p-8 text-center"><p class="text-sm text-muted">Loading properties…</p></div>
    } @else if (error(); as e) {
      <div class="rounded-xl border border-danger/40 bg-danger-subtle p-6 text-center" data-testid="props-error">
        <p class="text-sm text-content">{{ e }}</p>
        <button (click)="load()" class="mt-3 h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Try again</button>
      </div>
    } @else if (rows().length === 0) {
      <div class="rounded-xl border border-border bg-panel p-10 text-center" data-testid="props-empty">
        <p class="text-sm font-semibold text-content">No properties yet.</p>
        <p class="text-[13px] text-muted mt-1">Create the first one — it starts as a draft only staff and the owner can see.</p>
      </div>
    } @else {
      <div class="space-y-3" data-testid="props-list">
        @for (p of rows(); track p.id) {
          <div class="rounded-xl border border-border bg-panel p-4" [attr.data-testid]="'prop-' + p.id">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <a [routerLink]="['/properties/workspace']" [queryParams]="{ id: p.id }" class="text-[15px] font-semibold text-content hover:text-accent">{{ p.name }}</a>
                  <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full" [class]="statusClass(p.status)">{{ humanize(p.status) }}</span>
                </div>
                <p class="text-[12px] text-muted mt-0.5">
                  {{ p.areaLocality }}, {{ p.city }} · {{ p.stats.totalBeds }} beds ({{ p.stats.occupiedBeds }} occupied)
                  @if (p.minPricePaisa) { · from {{ p.minPricePaisa | inr }} }
                  · created {{ p.createdAt | date: 'd MMM y' }}
                </p>
                @if (p.status === 'REJECTED' && p.rejectionReason) {
                  <p class="mt-2 text-[12px] text-danger" [attr.data-testid]="'prop-reason-' + p.id">Review feedback: {{ p.rejectionReason }}</p>
                }
                @if (p.status === 'DRAFT' || p.status === 'REJECTED') {
                  <div class="flex flex-wrap gap-1.5 mt-2" [attr.data-testid]="'prop-readiness-' + p.id">
                    @for (c of checks(p); track c.label) {
                      <span class="text-[11px] px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                            [class]="c.ok ? 'bg-success-subtle text-success' : 'bg-warning-subtle text-warning'">
                        <os-icon [name]="c.ok ? 'check' : 'close'" [size]="12" /> {{ c.label }}
                      </span>
                    }
                  </div>
                }
              </div>
              <div class="flex flex-wrap gap-2 shrink-0">
                <a [routerLink]="['/properties/workspace']" [queryParams]="{ id: p.id }"
                   class="h-8 px-3 rounded-lg border border-border text-[12px] font-semibold text-content inline-flex items-center">Open</a>
                <a routerLink="/inventory" [queryParams]="{ property: p.id }"
                   class="h-8 px-3 rounded-lg border border-border text-[12px] font-semibold text-content inline-flex items-center">Rooms &amp; beds</a>
                @if ((p.status === 'DRAFT' || p.status === 'REJECTED') && canSubmit()) {
                  <button (click)="submit(p)" [disabled]="submitting() === p.id" [attr.data-testid]="'prop-submit-' + p.id"
                          class="h-8 px-3 rounded-lg text-[12px] font-semibold disabled:opacity-60"
                          [class]="p.readiness.ready && kycApproved() ? 'bg-accent text-white' : 'border border-border text-content'">
                    {{ submitting() === p.id ? 'Submitting…' : (p.status === 'REJECTED' ? 'Resubmit for review' : 'Submit for review') }}
                  </button>
                }
              </div>
            </div>
            @if (submitError()?.id === p.id) {
              <p class="mt-2 text-[13px] text-danger" [attr.data-testid]="'prop-submit-error-' + p.id">{{ submitError()!.msg }}</p>
            }
          </div>
        }
      </div>
    }
  `,
})
export class OwnerPropertiesTabComponent {
  private readonly properties = inject(PropertiesService);
  private readonly session = inject(SessionStore);

  readonly details = input.required<OwnerDetails>();
  readonly changed = output<void>();

  protected readonly humanize = humanize;
  protected readonly statusClass = statusClass;

  readonly rows = signal<ReviewQueueRow[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly submitting = signal<string | null>(null);
  readonly submitError = signal<{ id: string; msg: string } | null>(null);
  readonly toast = signal<string | null>(null);

  /** Counted from the list shown, so the line always agrees with the rows below it. */
  readonly counts = computed(() => {
    const r = this.rows();
    return {
      total: r.length,
      active: r.filter((p) => p.status === 'ACTIVE').length,
      review: r.filter((p) => p.status === 'PENDING_REVIEW').length,
      draft: r.filter((p) => p.status === 'DRAFT').length,
    };
  });

  /** V3_051 — approved BY ZURAPO: an approval by the PG they stay at doesn't let listings go for review. */
  readonly kycApproved = computed(() => this.details().kyc.status === 'APPROVED' && !this.details().kyc.needsStaffConfirmation);
  readonly canSubmit = computed(() => this.session.hasCapability('OWNER_MANAGEMENT'));

  constructor() {
    effect(() => { this.details().owner.id; this.load(); });
  }

  /** The readiness the server enforces on submit, as the review queue reports it. */
  checks(p: ReviewQueueRow): { label: string; ok: boolean }[] {
    return [
      { label: 'Beds', ok: p.readiness.hasBeds },
      { label: 'Photos', ok: p.readiness.hasPhotos },
      { label: 'Map pin', ok: p.readiness.hasLocation !== false },
      { label: 'Daily rates', ok: p.readiness.hasDailyPrices },
    ];
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.properties.ownerPortfolio(this.details().owner.id, undefined, 1, 100).subscribe({
      next: (r) => { this.rows.set(r.data ?? []); this.loading.set(false); },
      error: (e) => { this.error.set(apiErrorMessage(e, 'Could not load the properties.')); this.loading.set(false); },
    });
  }

  submit(p: ReviewQueueRow): void {
    this.submitting.set(p.id);
    this.submitError.set(null);
    this.properties.submit(p.id).subscribe({
      next: () => {
        this.submitting.set(null);
        this.toast.set(`${p.name} is in the review queue. Approve it in Property Review to make it live.`);
        this.changed.emit();          // refreshes counts + checklist; the effect reloads this list
      },
      error: (e) => { this.submitting.set(null); this.submitError.set({ id: p.id, msg: apiErrorMessage(e, 'Could not submit this listing.') }); },
    });
  }
}
