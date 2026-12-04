import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { last, switchMap } from 'rxjs';
import { AdminOwnersService, OWNER_KYC_DOC_TYPES, OwnerDetails } from '../../../core/data/admin-owners.service';
import { KycReviewDocument, UsersService } from '../../../core/data/users.service';
import { UploadService } from '../../../core/data/upload.service';
import { SessionStore } from '../../../core/auth/session.store';
import { apiErrorMessage } from '../../../core/http/api-error';
import { PrivateDocComponent } from '../../../shared/components/private-doc.component';
import { kycClass, kycLabel } from './owner-ui';

const ACCEPT = 'image/jpeg,image/png,application/pdf';
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * The owner's KYC, done for them: upload their documents (presign `kyc` for
 * the owner → PUT to private storage → register for the owner), then approve or
 * reject through the normal review. Each upload is recorded as done by the
 * acting admin. An APPROVED KYC takes no new documents (server rule).
 */
@Component({
  selector: 'os-owner-kyc-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, PrivateDocComponent],
  template: `
    @let d = details();
    <div class="grid lg:grid-cols-[1fr_360px] gap-5">
      <div class="space-y-5">
        <section class="rounded-xl border border-border bg-panel p-5" data-testid="kyc-status-card">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-base font-semibold text-content">Identity verification</h2>
              <p class="text-[13px] text-muted mt-0.5">
                @if (d.kyc.submittedAt) { Submitted {{ d.kyc.submittedAt | date: 'd MMM y, h:mm a' }} }
                @if (d.kyc.reviewedAt) { · decided {{ d.kyc.reviewedAt | date: 'd MMM y, h:mm a' }} }
                @if (!d.kyc.submittedAt) { Nothing uploaded yet. }
              </p>
            </div>
            @if (d.kyc.needsStaffConfirmation) {
              <span class="text-[12px] font-semibold px-2.5 py-1 rounded-full bg-warning-subtle text-warning" data-testid="kyc-badge">KYC to confirm</span>
            } @else {
              <span class="text-[12px] font-semibold px-2.5 py-1 rounded-full" [class]="kycClass(d.kyc.status)" data-testid="kyc-badge">{{ kycLabel(d.kyc.status) }}</span>
            }
          </div>
          @if (d.kyc.status === 'REJECTED' && d.kyc.rejectionReason) {
            <p class="mt-3 rounded-lg bg-danger-subtle text-danger text-[13px] px-3 py-2" data-testid="kyc-reason">Rejected: {{ d.kyc.rejectionReason }}</p>
          }

          @if (reviewable() && canReview()) {
            <div class="mt-4 pt-4 border-t border-border" data-testid="kyc-review">
              <p class="text-[13px] text-muted mb-2">Check every document, then decide. Approving lets this owner's listings go for review.</p>
              @if (rejecting()) {
                <div class="flex flex-wrap gap-2 items-start">
                  <input [(ngModel)]="reason" name="reason" data-testid="kyc-reject-reason" placeholder="What the owner needs to fix"
                         class="flex-1 min-w-[220px] h-10 px-3 rounded-lg border border-border bg-panel text-sm text-content" />
                  <button (click)="decide('REJECTED')" [disabled]="deciding() || !reason.trim()" data-testid="kyc-reject-confirm"
                          class="h-10 px-4 rounded-lg bg-danger text-white text-sm font-semibold disabled:opacity-60">Reject</button>
                  <button (click)="rejecting.set(false)" data-testid="kyc-reject-cancel" class="h-10 px-3 rounded-lg border border-border text-sm text-content">Cancel</button>
                </div>
              } @else {
                <div class="flex gap-2">
                  <button (click)="decide('APPROVED')" [disabled]="deciding() || docs().length === 0" data-testid="kyc-approve"
                          class="h-10 px-4 rounded-lg bg-success text-white text-sm font-semibold disabled:opacity-60">Approve KYC</button>
                  <button (click)="rejecting.set(true)" [disabled]="deciding()" data-testid="kyc-reject"
                          class="h-10 px-4 rounded-lg border border-danger text-danger text-sm font-semibold disabled:opacity-60">Reject…</button>
                </div>
              }
              @if (decideError(); as e) { <p class="mt-2 text-sm text-danger" data-testid="kyc-decide-error">{{ e }}</p> }
            </div>
          }

          @if (d.kyc.needsStaffConfirmation) {
            <!-- V3_051: approved by the PG they stay at — enough for a stay, not for listing. -->
            <div class="mt-4 pt-4 border-t border-border" data-testid="kyc-confirm">
              <p class="text-[13px] text-muted mb-2">
                The PG this person stays at approved these documents for their stay. Listing a property needs Zurapo’s own check:
                review every document, then confirm.
              </p>
              @if (canReview()) {
                <button (click)="decide('APPROVED')" [disabled]="deciding() || docs().length === 0" data-testid="kyc-confirm-staff"
                        class="h-10 px-4 rounded-lg bg-success text-white text-sm font-semibold disabled:opacity-60">Confirm KYC for listing</button>
              } @else {
                <p class="text-[13px] text-muted" data-testid="kyc-confirm-no-access">A KYC reviewer needs to confirm it.</p>
              }
              @if (decideError(); as e) { <p class="mt-2 text-sm text-danger" data-testid="kyc-confirm-error">{{ e }}</p> }
            </div>
          }
        </section>

        <section class="rounded-xl border border-border bg-panel p-5">
          <h2 class="text-base font-semibold text-content mb-3">Documents</h2>
          @if (docsLoading()) {
            <p class="text-sm text-muted">Loading documents…</p>
          } @else if (docsError(); as e) {
            <p class="text-sm text-danger" data-testid="kyc-docs-error">{{ e }}</p>
          } @else if (docs().length === 0) {
            <p class="text-sm text-muted" data-testid="kyc-docs-empty">No documents yet. Upload them on the right.</p>
          } @else {
            <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-3" data-testid="kyc-docs">
              @for (doc of docs(); track doc.id) {
                <div class="rounded-lg border border-border p-3">
                  <os-private-doc [kycUserId]="d.owner.id" [kycDocumentId]="doc.id" [mediaType]="doc.mediaType" [label]="docLabel(doc.docType)" />
                  <p class="text-[13px] font-semibold text-content mt-2">{{ docLabel(doc.docType) }}</p>
                  <p class="text-[11px] text-faint">#{{ doc.submissionNo }} · {{ doc.createdAt | date: 'd MMM y' }} · {{ doc.status }}</p>
                </div>
              }
            </div>
          }
        </section>
      </div>

      <aside class="rounded-xl border border-border bg-panel p-5 h-fit" data-testid="kyc-upload">
        <h2 class="text-base font-semibold text-content">Upload for the owner</h2>
        <p class="text-[12px] text-muted mt-1 mb-4">JPG, PNG or PDF. Recorded as uploaded by you.</p>
        @if (d.kyc.status === 'APPROVED') {
          <p class="text-[13px] text-muted" data-testid="kyc-upload-locked">KYC is approved, so no new documents can be added.</p>
        } @else {
          <div class="space-y-3">
            @for (t of docTypes; track t.type) {
              <div class="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                <div class="min-w-0">
                  <p class="text-[13px] font-semibold text-content">{{ t.label }}</p>
                  <p class="text-[11px]" [class]="has(t.type) ? 'text-success' : 'text-faint'">{{ has(t.type) ? 'Uploaded' : 'Missing' }}</p>
                </div>
                <label class="h-8 px-3 rounded-lg text-[12px] font-semibold inline-flex items-center cursor-pointer shrink-0"
                       [class]="uploading() ? 'opacity-50 pointer-events-none border border-border text-muted' : (has(t.type) ? 'border border-border text-content' : 'bg-accent text-white')">
                  {{ uploading() === t.type ? 'Uploading…' : (has(t.type) ? 'Replace' : 'Upload') }}
                  <input type="file" class="hidden" [accept]="accept" [attr.data-testid]="'kyc-file-' + t.type"
                         (change)="pick(t.type, $event)" [disabled]="!!uploading()" />
                </label>
              </div>
            }
          </div>
          @if (uploadError(); as e) { <p class="mt-3 text-sm text-danger" data-testid="kyc-upload-error">{{ e }}</p> }
          @if (uploadInfo(); as i) { <p class="mt-3 text-sm text-success" data-testid="kyc-upload-info">{{ i }}</p> }
        }
      </aside>
    </div>
  `,
})
export class OwnerKycTabComponent {
  private readonly owners = inject(AdminOwnersService);
  private readonly users = inject(UsersService);
  private readonly uploads = inject(UploadService);
  private readonly session = inject(SessionStore);

  readonly details = input.required<OwnerDetails>();
  readonly changed = output<void>();

  protected readonly docTypes = OWNER_KYC_DOC_TYPES;
  protected readonly accept = ACCEPT;
  protected readonly kycLabel = kycLabel;
  protected readonly kycClass = kycClass;

  readonly docs = signal<KycReviewDocument[]>([]);
  readonly docsLoading = signal(true);
  readonly docsError = signal<string | null>(null);
  readonly uploading = signal<string | null>(null);
  readonly uploadError = signal<string | null>(null);
  readonly uploadInfo = signal<string | null>(null);
  readonly rejecting = signal(false);
  readonly deciding = signal(false);
  readonly decideError = signal<string | null>(null);
  protected reason = '';

  readonly reviewable = computed(() => ['SUBMITTED', 'UNDER_REVIEW'].includes(this.details().kyc.status));
  readonly canReview = computed(() => this.session.hasCapability('KYC_OPERATIONS'));

  constructor() {
    // Reload the documents whenever the record changes (e.g. after an upload or decision).
    effect(() => { this.details(); this.loadDocs(); });
  }

  docLabel(type: string): string {
    return OWNER_KYC_DOC_TYPES.find((t) => t.type === type)?.label ?? type.replace(/_/g, ' ');
  }

  has(type: string): boolean { return this.docs().some((d) => d.docType === type); }

  loadDocs(): void {
    this.docsLoading.set(true);
    this.docsError.set(null);
    this.users.kycReviewDocuments(this.details().owner.id).subscribe({
      next: (d) => { this.docs.set(d ?? []); this.docsLoading.set(false); },
      error: (e) => { this.docsError.set(apiErrorMessage(e, 'Could not load the documents.')); this.docsLoading.set(false); },
    });
  }

  pick(docType: string, ev: Event): void {
    const inputEl = ev.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';                     // the same file can be picked again after an error
    if (!file) return;
    this.uploadError.set(null);
    this.uploadInfo.set(null);
    if (!ACCEPT.split(',').includes(file.type)) { this.uploadError.set('Use a JPG, PNG or PDF file.'); return; }
    if (file.size > MAX_BYTES) { this.uploadError.set('That file is larger than 10 MB.'); return; }

    const ownerId = this.details().owner.id;
    this.uploading.set(docType);
    this.uploads.presign('kyc', ownerId, file).pipe(
      switchMap((p) => this.uploads.putToStorage(p.uploadUrl, file).pipe(
        last(),                             // wait for the PUT to finish, not its first event
        switchMap(() => this.owners.addKycDocument(ownerId, docType, p.key)),
      )),
    ).subscribe({
      next: () => {
        this.uploading.set(null);
        this.uploadInfo.set(`${this.docLabel(docType)} uploaded.`);
        this.changed.emit();
      },
      error: (e) => { this.uploading.set(null); this.uploadError.set(apiErrorMessage(e, 'The upload failed. Try again.')); },
    });
  }

  decide(decision: 'APPROVED' | 'REJECTED'): void {
    this.deciding.set(true);
    this.decideError.set(null);
    this.users.reviewKyc(this.details().owner.id, decision, decision === 'REJECTED' ? this.reason.trim() : undefined).subscribe({
      next: () => { this.deciding.set(false); this.rejecting.set(false); this.reason = ''; this.changed.emit(); },
      error: (e) => { this.deciding.set(false); this.decideError.set(apiErrorMessage(e, 'Could not record the decision.')); },
    });
  }
}
