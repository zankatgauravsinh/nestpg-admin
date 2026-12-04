import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AdminOwnersService, OWNER_KYC_DOC_TYPES, OwnerActivity } from '../../../core/data/admin-owners.service';
import { apiErrorMessage } from '../../../core/http/api-error';
import { IconComponent } from '../../../shared/components/icon.component';
import { ROLE_LABELS } from './owner-ui';

const FIELD_LABELS: Record<string, string> = {
  email: 'email', fullName: 'name', dateOfBirth: 'date of birth', gender: 'gender', addressLine1: 'address',
  city: 'city', state: 'state', pincode: 'pincode', occupation: 'occupation',
  emergencyContactName: 'emergency contact', emergencyContactPhone: 'emergency contact phone',
};

/**
 * Who did what for this owner: every on-behalf write staff made (profile,
 * KYC uploads, properties created / submitted) plus the KYC decisions — newest
 * first, each with the acting person and role.
 */
@Component({
  selector: 'os-owner-activity-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, IconComponent],
  template: `
    @if (loading()) {
      <div class="rounded-xl border border-border bg-panel p-8 text-center"><p class="text-sm text-muted">Loading activity…</p></div>
    } @else if (error(); as e) {
      <div class="rounded-xl border border-danger/40 bg-danger-subtle p-6 text-center" data-testid="activity-error">
        <p class="text-sm text-content">{{ e }}</p>
        <button (click)="load()" class="mt-3 h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Try again</button>
      </div>
    } @else if (items().length === 0) {
      <div class="rounded-xl border border-border bg-panel p-10 text-center" data-testid="activity-empty">
        <p class="text-sm text-muted">Nothing done for this owner yet.</p>
      </div>
    } @else {
      <ol class="rounded-xl border border-border bg-panel divide-y divide-border" data-testid="activity-list">
        @for (a of items(); track a.id) {
          <li class="flex items-start gap-3 px-4 py-3" [attr.data-testid]="'activity-' + a.action">
            <span class="mt-0.5 h-8 w-8 shrink-0 rounded-full grid place-items-center bg-canvas text-muted"><os-icon [name]="icon(a.action)" [size]="16" /></span>
            <div class="flex-1 min-w-0">
              <p class="text-sm text-content">
                {{ describe(a) }}
                @if (a.entityType === 'property' && a.entityId) {
                  · <a [routerLink]="['/properties/workspace']" [queryParams]="{ id: a.entityId }" class="text-accent">open</a>
                }
              </p>
              <p class="text-[12px] text-faint mt-0.5">
                {{ a.actor ? (a.actor.name || 'Staff member') + ' · ' + role(a.actor.role) : 'Unknown' }} · {{ a.createdAt | date: 'd MMM y, h:mm a' }}
              </p>
            </div>
          </li>
        }
      </ol>
    }
  `,
})
export class OwnerActivityTabComponent {
  private readonly svc = inject(AdminOwnersService);

  readonly ownerId = input.required<string>();
  readonly items = signal<OwnerActivity[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  constructor() {
    effect(() => { this.ownerId(); untracked(() => this.load()); });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.svc.activity(this.ownerId()).subscribe({
      next: (a) => { this.items.set(a ?? []); this.loading.set(false); },
      error: (e) => { this.error.set(apiErrorMessage(e, 'Could not load the activity.')); this.loading.set(false); },
    });
  }

  role(r: string): string { return ROLE_LABELS[r] ?? r; }

  icon(action: string): string {
    return ({
      PROFILE_UPDATED: 'edit', KYC_DOCUMENT_UPLOADED: 'upload_file', KYC_APPROVED: 'verified', KYC_REJECTED: 'gpp_bad',
      PROPERTY_CREATED: 'add_home', PROPERTY_SUBMITTED: 'send', OWNER_ROLE_ADDED: 'person_add',
    } as Record<string, string>)[action] ?? 'history';
  }

  describe(a: OwnerActivity): string {
    const d = a.details ?? {};
    switch (a.action) {
      case 'PROFILE_UPDATED': {
        const fields = (Array.isArray(d['fields']) ? d['fields'] : []) as string[];
        return `Updated the profile: ${fields.map((f) => FIELD_LABELS[f] ?? f).join(', ') || 'details'}`;
      }
      case 'KYC_DOCUMENT_UPLOADED': {
        const t = String(d['docType'] ?? '');
        return `Uploaded ${OWNER_KYC_DOC_TYPES.find((x) => x.type === t)?.label ?? 'a KYC document'}`;
      }
      // V3_051: a staff confirmation of a PG-approved KYC carries its reason.
      case 'KYC_APPROVED': return `Approved the KYC${d['reason'] ? `: ${d['reason']}` : ''}`;
      // V3_051: the number was already a resident's — owner access was added to that account.
      case 'OWNER_ROLE_ADDED': return 'Added owner access to their existing Zurapo account';
      case 'KYC_REJECTED': return `Rejected the KYC${d['reason'] ? `: ${d['reason']}` : ''}`;
      case 'PROPERTY_CREATED': return `Created the property ${d['propertyName'] ?? ''}`.trim();
      case 'PROPERTY_SUBMITTED':
        return `${d['resubmission'] ? 'Resubmitted' : 'Submitted'} ${d['propertyName'] ?? 'a property'} for review`;
      default: return a.action.replace(/_/g, ' ').toLowerCase();
    }
  }
}
