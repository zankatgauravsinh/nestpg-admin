import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { UsersService, ApiUser, KycReviewDocument, userDisplayName } from '../../core/data/users.service';
import { apiErrorMessage } from '../../core/http/api-error';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { MetricCardComponent } from '../../shared/components/metric-card.component';
import { EntityAvatarComponent } from '../../shared/components/entity-avatar.component';
import { StatusPillComponent } from '../../shared/components/status-pill.component';
import { DrawerShellComponent } from '../../shared/components/drawer-shell.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { IconComponent } from '../../shared/components/icon.component';

/** KYC states that wait for a reviewer's decision (`KycService.review` accepts only these). */
const AWAITING = ['SUBMITTED', 'UNDER_REVIEW'] as const;
type RoleFilter = 'ALL' | 'OWNERS' | 'RESIDENTS';
const OWNER_ROLES = new Set(['PG_OWNER', 'PROP_MANAGER']);

const DOC_LABELS: Record<string, string> = {
  AADHAAR_FRONT: 'Aadhaar (front)', AADHAAR_BACK: 'Aadhaar (back)', PAN: 'PAN card', SELFIE: 'Selfie',
};

/**
 * KYC review queue — residents AND property owners. Since 2026-12-04 an owner
 * cannot submit a listing until their KYC is APPROVED here (server:
 * OWNER_NOT_VERIFIED), so owners are first-class in this queue. The list is
 * filtered server-side (`GET /users?kycStatus=…`); documents are viewed through
 * 60-second signed links resolved from the document id (never a storage key).
 */
@Component({
  selector: 'os-kyc-queue',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe, FormsModule, PageHeaderComponent, MetricCardComponent, EntityAvatarComponent, StatusPillComponent,
    DrawerShellComponent, EmptyStateComponent, IconComponent,
  ],
  template: `
    <os-page-header eyebrow="Operations" title="KYC Verification"
      subtitle="Identity checks for residents and property owners. Owners can submit listings only after you approve their KYC." />

    <div class="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
      <os-metric label="Awaiting review" [value]="all().length" icon="verified_user" />
      <os-metric label="Owners waiting" [value]="ownerCount()" icon="real_estate_agent" />
      <os-metric label="Residents waiting" [value]="all().length - ownerCount()" icon="person" />
    </div>

    <div class="flex gap-2 mb-3" role="tablist">
      @for (f of filters; track f.id) {
        <button role="tab" [attr.aria-selected]="filter() === f.id" (click)="filter.set(f.id)" [attr.data-testid]="'kyc-filter-' + f.id"
          class="h-8 px-3 rounded-full text-[13px] font-medium border transition"
          [class.bg-accent]="filter() === f.id" [class.text-white]="filter() === f.id" [class.border-accent]="filter() === f.id"
          [class.border-border]="filter() !== f.id" [class.text-muted]="filter() !== f.id">{{ f.label }}</button>
      }
    </div>

    <div class="bg-panel border border-border rounded-[16px] overflow-hidden">
      @if (loadError()) {
        <div class="p-5 text-sm text-danger flex items-center gap-2" data-testid="kyc-load-error">
          <os-icon name="error" [size]="16" /> {{ loadError() }}
          <button (click)="load()" class="ml-auto h-8 px-3 rounded-lg border border-border text-content text-[13px]">Retry</button>
        </div>
      } @else if (queue().length) {
        <ul>
          @for (u of queue(); track u.id) {
            <li class="flex items-center gap-3 px-5 py-3 border-t border-border-subtle first:border-t-0 hover:bg-canvas/60 transition cursor-pointer"
              (click)="open(u)" [attr.data-testid]="'kyc-row-' + u.id">
              <os-avatar [name]="name(u)" [size]="38" />
              <div class="min-w-0 flex-1">
                <p class="text-sm font-medium text-content truncate">{{ name(u) }}</p>
                <p class="text-xs text-muted truncate">{{ u.phone ?? u.email ?? '' }}</p>
              </div>
              <span class="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full"
                [class.bg-accent-subtle]="isOwner(u)" [class.text-accent]="isOwner(u)"
                [class.bg-canvas]="!isOwner(u)" [class.text-muted]="!isOwner(u)">{{ roleLabel(u) }}</span>
              <os-status-pill [status]="u.kycStatus ?? 'NOT_STARTED'" />
            </li>
          }
        </ul>
      } @else {
        <os-empty-state icon="verified_user" title="Queue is clear"
          message="Residents and owners who have uploaded KYC documents appear here until you approve or reject them." />
      }
    </div>
    @if (msg()) { <p class="mt-3 text-xs text-success flex items-center gap-1" data-testid="kyc-msg"><os-icon name="check" [size]="14" /> {{ msg() }}</p> }

    <os-drawer [open]="!!select()" [title]="select() ? name(select()!) : ''" subtitle="Identity review" (closed)="close()">
      @if (select(); as u) {
        <div class="space-y-4">
          <div class="flex items-center justify-between"><span class="text-sm text-muted">Account</span><span class="text-sm font-medium text-content">{{ roleLabel(u) }}</span></div>
          <div class="flex items-center justify-between"><span class="text-sm text-muted">Status</span><os-status-pill [status]="u.kycStatus ?? 'NOT_STARTED'" /></div>
          <div class="rounded-xl border border-border p-3"><p class="text-[11px] text-faint mb-0.5">Contact</p><p class="text-sm text-content">{{ u.phone ?? u.email ?? '—' }}</p></div>
          @if (isOwner(u)) {
            <div class="rounded-lg bg-info-subtle text-info text-[13px] px-3 py-2" data-testid="kyc-owner-note">
              Approving lets this owner submit their listings for review. Each listing is still reviewed separately.
            </div>
          }

          <div>
            <p class="text-[12px] font-semibold uppercase tracking-wider text-muted mb-2 flex items-center gap-1.5"><os-icon name="lock" [size]="14" /> Documents (private)</p>
            @if (docsLoading()) {
              <p class="text-sm text-muted">Loading documents…</p>
            } @else if (docsError()) {
              <p class="text-sm text-danger">{{ docsError() }}</p>
            } @else if (docs().length) {
              <ul class="space-y-2">
                @for (d of docs(); track d.id) {
                  <li class="rounded-xl border border-border p-3" [attr.data-testid]="'kyc-doc-' + d.id">
                    <div class="flex items-center gap-2">
                      <os-icon [name]="d.mediaType === 'pdf' ? 'picture_as_pdf' : 'image'" [size]="18" />
                      <div class="min-w-0 flex-1">
                        <p class="text-sm font-medium text-content">{{ docLabel(d.docType) }}</p>
                        <p class="text-[11px] text-faint">Upload #{{ d.submissionNo }} · {{ d.createdAt | date: 'd MMM y' }}</p>
                      </div>
                      <button (click)="view(u, d)" [disabled]="viewing() === d.id" class="h-8 px-3 rounded-lg border border-border text-[13px] text-content disabled:opacity-60">
                        {{ viewing() === d.id ? 'Opening…' : 'View' }}
                      </button>
                    </div>
                    @if (preview()?.id === d.id) {
                      @if (d.mediaType === 'image') {
                        <img [src]="preview()!.url" [alt]="docLabel(d.docType)" class="mt-3 w-full max-h-80 object-contain rounded-lg bg-canvas" />
                      } @else {
                        <a [href]="preview()!.url" target="_blank" rel="noopener noreferrer" class="mt-3 inline-flex items-center gap-1 text-[13px] text-accent font-medium">
                          <os-icon name="open_in_new" [size]="14" /> Open document (link expires in a minute)
                        </a>
                      }
                    }
                  </li>
                }
              </ul>
            } @else {
              <p class="text-sm text-muted">No documents uploaded.</p>
            }
          </div>

          @if (rejecting()) {
            <label class="block">
              <span class="text-[12px] font-medium text-muted">Reason (shown to the {{ isOwner(u) ? 'owner' : 'resident' }})</span>
              <textarea [(ngModel)]="reason" rows="3" data-testid="kyc-reject-reason"
                class="mt-1 w-full rounded-lg border border-border bg-panel p-2 text-sm text-content"
                placeholder="e.g. The PAN photo is blurred — please upload a clearer one."></textarea>
            </label>
          }
          @if (reviewError()) { <p class="text-xs text-danger" data-testid="kyc-review-error">{{ reviewError() }}</p> }
        </div>
      }
      <div footer class="flex gap-2">
        @if (rejecting()) {
          <button (click)="rejecting.set(false)" [disabled]="reviewing()" class="flex-1 h-10 rounded-lg border border-border text-sm font-semibold text-content">Back</button>
          <button (click)="review('REJECTED')" [disabled]="reviewing() || !reason.trim()" data-testid="kyc-confirm-reject"
            class="flex-1 h-10 rounded-lg bg-danger text-white text-sm font-semibold disabled:opacity-60">Reject with reason</button>
        } @else {
          <button (click)="rejecting.set(true)" [disabled]="reviewing()" data-testid="kyc-reject"
            class="flex-1 h-10 rounded-lg bg-danger text-white text-sm font-semibold disabled:opacity-60">Reject</button>
          <button (click)="review('APPROVED')" [disabled]="reviewing()" data-testid="kyc-approve"
            class="flex-1 h-10 rounded-lg bg-success text-white text-sm font-semibold disabled:opacity-60">Approve identity</button>
        }
      </div>
    </os-drawer>
  `,
})
export class KycQueueComponent {
  private readonly svc = inject(UsersService);

  readonly filters: { id: RoleFilter; label: string }[] = [
    { id: 'ALL', label: 'All' }, { id: 'OWNERS', label: 'Owners' }, { id: 'RESIDENTS', label: 'Residents' },
  ];
  readonly filter = signal<RoleFilter>('ALL');
  readonly all = signal<ApiUser[]>([]);
  readonly loadError = signal<string | null>(null);
  readonly ownerCount = computed(() => this.all().filter((u) => this.isOwner(u)).length);
  readonly queue = computed(() => {
    const f = this.filter();
    return this.all().filter((u) => f === 'ALL' || (f === 'OWNERS') === this.isOwner(u));
  });

  readonly select = signal<ApiUser | null>(null);
  readonly docs = signal<KycReviewDocument[]>([]);
  readonly docsLoading = signal(false);
  readonly docsError = signal<string | null>(null);
  readonly viewing = signal<string | null>(null);
  readonly preview = signal<{ id: string; url: string } | null>(null);
  readonly rejecting = signal(false);
  readonly reviewing = signal(false);
  readonly reviewError = signal<string | null>(null);
  readonly msg = signal<string | null>(null);
  reason = '';

  constructor() { this.load(); }

  load(): void {
    this.loadError.set(null);
    this.svc.kycQueue(AWAITING).subscribe({
      next: (rows) => this.all.set(rows ?? []),
      error: (e) => this.loadError.set(apiErrorMessage(e, 'Could not load the KYC queue.')),
    });
  }

  name(u: ApiUser): string { return userDisplayName(u); }
  isOwner(u: ApiUser): boolean { return OWNER_ROLES.has(String(u.role ?? '')); }
  roleLabel(u: ApiUser): string {
    return u.role === 'PG_OWNER' ? 'Owner' : u.role === 'PROP_MANAGER' ? 'Manager' : u.role === 'TENANT' ? 'Resident' : String(u.role ?? '—');
  }
  docLabel(t: string): string { return DOC_LABELS[t] ?? t.replace(/_/g, ' ').toLowerCase(); }

  open(u: ApiUser): void {
    this.select.set(u);
    this.rejecting.set(false); this.reason = ''; this.reviewError.set(null); this.preview.set(null);
    this.docs.set([]); this.docsError.set(null); this.docsLoading.set(true);
    this.svc.kycReviewDocuments(u.id).subscribe({
      next: (d) => { this.docs.set(d ?? []); this.docsLoading.set(false); },
      error: (e) => { this.docsError.set(apiErrorMessage(e, 'Could not load the documents.')); this.docsLoading.set(false); },
    });
  }
  close(): void { this.select.set(null); this.preview.set(null); }

  view(u: ApiUser, d: KycReviewDocument): void {
    this.viewing.set(d.id);
    this.svc.kycDocumentUrl(u.id, d.id).subscribe({
      next: (r) => { this.preview.set({ id: d.id, url: r.url }); this.viewing.set(null); },
      error: (e) => { this.docsError.set(apiErrorMessage(e, 'Could not open the document.')); this.viewing.set(null); },
    });
  }

  review(decision: 'APPROVED' | 'REJECTED'): void {
    const u = this.select();
    if (!u || this.reviewing()) return;
    const reason = decision === 'REJECTED' ? this.reason.trim() : undefined;
    if (decision === 'REJECTED' && !reason) return;
    this.reviewing.set(true); this.reviewError.set(null);
    this.svc.reviewKyc(u.id, decision, reason).subscribe({
      next: () => {
        this.reviewing.set(false);
        const who = this.name(u);
        this.msg.set(decision === 'APPROVED'
          ? (this.isOwner(u) ? `${who} is verified and can now submit listings.` : `${who} is verified.`)
          : `${who}'s KYC was rejected. They’ll see your reason.`);
        this.close();
        this.load(); // decided rows leave the queue
      },
      error: (e) => { this.reviewing.set(false); this.reviewError.set(apiErrorMessage(e, 'Could not save the decision.')); },
    });
  }
}
