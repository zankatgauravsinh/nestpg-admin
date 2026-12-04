import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AdminOwnersService, OwnerChecklistKey, OwnerDetails } from '../../../core/data/admin-owners.service';
import { SessionStore } from '../../../core/auth/session.store';
import { apiErrorMessage } from '../../../core/http/api-error';
import { IconComponent } from '../../../shared/components/icon.component';
import { alsoRoleChips, kycClass, kycLabel, statusClass, humanize } from './owner-ui';
import { OwnerProfileTabComponent } from './owner-profile-tab.component';
import { OwnerKycTabComponent } from './owner-kyc-tab.component';
import { OwnerPropertiesTabComponent } from './owner-properties-tab.component';
import { OwnerRecordsTabComponent } from './owner-records-tab.component';
import { OwnerActivityTabComponent } from './owner-activity-tab.component';

export type OwnerTab = 'overview' | 'profile' | 'kyc' | 'properties' | 'bookings' | 'residents' | 'payments' | 'activity';
const TABS: { id: OwnerTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'profile', label: 'Profile' },
  { id: 'kyc', label: 'KYC' },
  { id: 'properties', label: 'Properties' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'residents', label: 'Residents' },
  { id: 'payments', label: 'Payments' },
  { id: 'activity', label: 'Activity' },
];

interface Step { key: OwnerChecklistKey; title: string; hint: string; action?: { label: string; tab?: OwnerTab; create?: boolean } }

/** "Get this owner live" — the order an owner actually goes live in. */
const STEPS: Step[] = [
  { key: 'PHONE_VERIFIED', title: 'Phone verified', hint: 'The owner verifies the one-time code sent to their phone. Only they can do this.' },
  { key: 'PROFILE_NAME', title: 'Profile filled in', hint: 'Their name (and anything else you have) on the Profile tab.', action: { label: 'Edit profile', tab: 'profile' } },
  { key: 'KYC_DOCUMENTS', title: 'KYC documents uploaded', hint: 'Upload their Aadhaar and PAN — for example the photos they sent you.', action: { label: 'Upload KYC', tab: 'kyc' } },
  { key: 'KYC_APPROVED', title: 'KYC approved by Zurapo', hint: 'Check the documents and approve. Listings can only go for review after this — an approval by the PG they stay at doesn’t count until Zurapo confirms it.', action: { label: 'Review KYC', tab: 'kyc' } },
  { key: 'FIRST_PROPERTY', title: 'First property created', hint: 'Create the property, then add buildings, rooms, beds, photos and the map pin.', action: { label: 'Create property', create: true } },
  { key: 'LISTING_LIVE', title: 'A listing is live', hint: 'Submit it for review on their behalf, then approve it in Property Review.', action: { label: 'Open properties', tab: 'properties' } },
];

/**
 * One owner, everything about them, and their work done for them.
 *
 * Zurapo runs early owners' accounts (2026-12-04): Super and Ops admins
 * (OWNER_MANAGEMENT) edit the profile and email (never the login phone), upload
 * and approve KYC, create properties and submit them for review on the owner's
 * behalf. Every such write is recorded server-side and shown on the Activity
 * tab. Suspending the account stays Super (OWNER_ADMINISTRATION).
 */
@Component({
  selector: 'os-owner-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe, RouterLink, IconComponent,
    OwnerProfileTabComponent, OwnerKycTabComponent, OwnerPropertiesTabComponent, OwnerRecordsTabComponent, OwnerActivityTabComponent,
  ],
  template: `
    <div class="p-4 sm:p-6 max-w-[1300px] mx-auto">
      <a routerLink="/admin/owners" class="inline-flex items-center gap-1 text-[13px] text-muted hover:text-accent mb-3" data-testid="back">
        <os-icon name="arrow_back" [size]="16" /> Property Owners
      </a>

      @if (loading() && !details()) {
        <div class="rounded-xl border border-border bg-panel p-10 text-center" data-testid="owner-loading">
          <p class="text-sm text-muted">Loading owner…</p>
        </div>
      } @else if (error(); as err) {
        <div class="rounded-xl border border-danger/40 bg-danger-subtle p-8 text-center" data-testid="owner-error">
          <os-icon name="error" [size]="28" />
          <p class="mt-2 text-sm font-semibold text-content">This owner could not be loaded.</p>
          <p class="text-sm text-muted">{{ err }}</p>
          <button (click)="reload()" class="mt-4 h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Try again</button>
        </div>
      } @else if (details(); as d) {
        <!-- Header -->
        <div class="rounded-xl border border-border bg-panel p-5 mb-5" data-testid="owner-header">
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="min-w-0">
              <p class="text-[11px] font-semibold tracking-wider text-accent uppercase">Property owner</p>
              <h1 class="text-2xl font-bold text-content truncate" data-testid="owner-name">{{ d.owner.name || d.owner.phone }}</h1>
              <p class="text-sm text-muted mt-1">
                {{ d.owner.phone }} · {{ d.owner.email ?? 'no email' }} · joined {{ d.owner.createdAt | date: 'd MMM y' }}
                · last sign-in {{ d.owner.lastLoginAt ? (d.owner.lastLoginAt | date: 'd MMM y, h:mm a') : 'never' }}
              </p>
              <div class="flex flex-wrap gap-2 mt-3">
                <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full" [class]="statusClass(d.owner.status)" data-testid="owner-status">{{ humanize(d.owner.status) }}</span>
                @if (d.kyc.needsStaffConfirmation) {
                  <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-warning-subtle text-warning" data-testid="owner-kyc">KYC to confirm</span>
                } @else {
                  <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full" [class]="kycClass(d.kyc.status)" data-testid="owner-kyc">{{ kycLabel(d.kyc.status) }}</span>
                }
                @for (chip of alsoRoles(); track chip) {
                  <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-canvas text-muted border border-border" data-testid="owner-also">{{ chip }}</span>
                }
                <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                      [class]="d.owner.onboarding.phoneVerified ? 'bg-success-subtle text-success' : 'bg-warning-subtle text-warning'">
                  {{ d.owner.onboarding.phoneVerified ? 'Phone verified' : 'Awaiting code' }}
                </span>
              </div>
            </div>
            <div class="flex flex-wrap gap-2">
              <a routerLink="/properties/new" [queryParams]="{ ownerId: d.owner.id }" data-testid="header-create-property"
                 class="h-9 px-3 rounded-lg bg-accent text-white text-[13px] font-semibold inline-flex items-center gap-1">
                <os-icon name="add_home" [size]="16" /> Create property
              </a>
              @if (canAdminister()) {
                @if (d.owner.status === 'SUSPENDED') {
                  <button (click)="setStatus('ACTIVE')" [disabled]="acting()" data-testid="owner-activate"
                          class="h-9 px-3 rounded-lg border border-border text-content text-[13px] font-semibold disabled:opacity-60">Reactivate</button>
                } @else {
                  <button (click)="setStatus('SUSPENDED')" [disabled]="acting()" data-testid="owner-suspend"
                          class="h-9 px-3 rounded-lg border border-danger text-danger text-[13px] font-semibold disabled:opacity-60">Suspend</button>
                }
              }
            </div>
          </div>
          @if (toast(); as t) { <p class="mt-3 text-sm text-content" data-testid="owner-toast">{{ t }}</p> }
          @if (actionError(); as ae) { <p class="mt-3 text-sm text-danger" data-testid="owner-action-error">{{ ae }}</p> }
        </div>

        <!-- Tabs -->
        <div class="border-b border-border mb-5 flex gap-1 overflow-x-auto os-scroll" role="tablist">
          @for (t of tabs; track t.id) {
            <button (click)="setTab(t.id)" role="tab" [attr.aria-selected]="tab() === t.id" [attr.data-testid]="'tab-' + t.id"
              class="px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition"
              [class]="tab() === t.id ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-content'">
              {{ t.label }}
            </button>
          }
        </div>

        @switch (tab()) {
          @case ('overview') {
            <div class="grid lg:grid-cols-[1fr_340px] gap-5">
              <section class="rounded-xl border border-border bg-panel p-5" data-testid="checklist">
                <div class="flex items-center justify-between mb-1">
                  <h2 class="text-base font-semibold text-content">Get this owner live</h2>
                  <span class="text-[13px] text-muted" data-testid="checklist-progress">{{ doneCount() }} of {{ steps.length }} done</span>
                </div>
                <div class="h-1.5 rounded-full bg-canvas overflow-hidden mb-4">
                  <div class="h-full bg-accent transition-all" [style.width.%]="(doneCount() / steps.length) * 100"></div>
                </div>
                <ol class="space-y-2">
                  @for (s of steps; track s.key; let i = $index) {
                    <li class="flex items-start gap-3 rounded-lg border border-border px-3 py-3"
                        [class.bg-canvas]="done(s.key)" [attr.data-testid]="'step-' + s.key" [attr.data-done]="done(s.key)">
                      <span class="mt-0.5 h-6 w-6 shrink-0 rounded-full grid place-items-center text-[12px] font-bold"
                            [class]="done(s.key) ? 'bg-success text-white' : (s.key === nextStep() ? 'bg-accent text-white' : 'bg-canvas text-muted border border-border')">
                        @if (done(s.key)) { <os-icon name="check" [size]="14" /> } @else { {{ i + 1 }} }
                      </span>
                      <div class="flex-1 min-w-0">
                        <p class="text-sm font-semibold" [class.text-muted]="done(s.key)" [class.text-content]="!done(s.key)">{{ s.title }}</p>
                        @if (!done(s.key)) { <p class="text-[12px] text-muted mt-0.5">{{ s.hint }}</p> }
                      </div>
                      @if (!done(s.key) && s.action) {
                        @if (s.action.create) {
                          <a routerLink="/properties/new" [queryParams]="{ ownerId: d.owner.id }" [attr.data-testid]="'step-action-' + s.key"
                             class="h-8 px-3 rounded-lg text-[12px] font-semibold inline-flex items-center shrink-0"
                             [class]="s.key === nextStep() ? 'bg-accent text-white' : 'border border-border text-content'">{{ s.action.label }}</a>
                        } @else {
                          <button (click)="setTab(s.action.tab!)" [attr.data-testid]="'step-action-' + s.key"
                                  class="h-8 px-3 rounded-lg text-[12px] font-semibold shrink-0"
                                  [class]="s.key === nextStep() ? 'bg-accent text-white' : 'border border-border text-content'">{{ s.action.label }}</button>
                        }
                      }
                    </li>
                  }
                </ol>
              </section>

              <aside class="space-y-3" data-testid="stats">
                <div class="rounded-xl border border-border bg-panel p-4">
                  <p class="text-[11px] uppercase text-faint font-semibold">Properties</p>
                  <p class="text-2xl font-bold text-content">{{ d.owner.properties.total }}</p>
                  <p class="text-[12px] text-muted">{{ d.owner.properties.active }} live · {{ d.owner.properties.pendingReview }} in review · {{ d.owner.properties.draft }} draft</p>
                </div>
                <div class="rounded-xl border border-border bg-panel p-4">
                  <p class="text-[11px] uppercase text-faint font-semibold">Beds</p>
                  <p class="text-2xl font-bold text-content" data-testid="stat-beds">{{ d.stats.beds.total }}</p>
                  <p class="text-[12px] text-muted">{{ d.stats.beds.occupied }} occupied · {{ d.stats.beds.available }} available</p>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <button (click)="setTab('residents')" class="rounded-xl border border-border bg-panel p-4 text-left hover:border-accent">
                    <p class="text-[11px] uppercase text-faint font-semibold">Residents</p>
                    <p class="text-2xl font-bold text-content">{{ d.stats.currentResidents }}</p>
                    <p class="text-[12px] text-muted">current</p>
                  </button>
                  <button (click)="setTab('bookings')" class="rounded-xl border border-border bg-panel p-4 text-left hover:border-accent">
                    <p class="text-[11px] uppercase text-faint font-semibold">Bookings</p>
                    <p class="text-2xl font-bold text-content">{{ d.stats.bookings.checkedIn }}</p>
                    <p class="text-[12px] text-muted">checked in · {{ d.stats.bookings.upcoming }} upcoming</p>
                  </button>
                </div>
              </aside>
            </div>
          }
          @case ('profile') { <os-owner-profile-tab [details]="d" (saved)="onSaved($event, 'Profile saved.')" /> }
          @case ('kyc') { <os-owner-kyc-tab [details]="d" (changed)="reload()" /> }
          @case ('properties') { <os-owner-properties-tab [details]="d" (changed)="reload()" /> }
          @case ('bookings') { <os-owner-records-tab kind="bookings" [ownerId]="d.owner.id" /> }
          @case ('residents') { <os-owner-records-tab kind="residents" [ownerId]="d.owner.id" /> }
          @case ('payments') { <os-owner-records-tab kind="payments" [ownerId]="d.owner.id" /> }
          @case ('activity') { <os-owner-activity-tab [ownerId]="d.owner.id" /> }
        }
      }
    </div>
  `,
})
export class OwnerDetailComponent {
  private readonly svc = inject(AdminOwnersService);
  private readonly session = inject(SessionStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly tabs = TABS;
  protected readonly steps = STEPS;
  protected readonly kycLabel = kycLabel;
  protected readonly kycClass = kycClass;
  protected readonly statusClass = statusClass;
  protected readonly humanize = humanize;

  readonly id = this.route.snapshot.paramMap.get('id') ?? '';
  readonly details = signal<OwnerDetails | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly tab = signal<OwnerTab>(this.initialTab());
  readonly acting = signal(false);
  readonly toast = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);

  readonly canAdminister = computed(() => this.session.hasCapability('OWNER_ADMINISTRATION'));
  /** V3_051 — "Also a resident": the same person stays with Zurapo on this number. */
  readonly alsoRoles = computed(() => alsoRoleChips(this.details()?.owner.roles, 'PG_OWNER'));
  private readonly doneMap = computed(() => new Map((this.details()?.checklist ?? []).map((c) => [c.key, c.done])));
  readonly doneCount = computed(() => STEPS.filter((s) => this.doneMap().get(s.key)).length);
  /** The first step not yet done — highlighted as "do this next". */
  readonly nextStep = computed(() => STEPS.find((s) => !this.doneMap().get(s.key))?.key ?? null);

  constructor() { this.reload(); }

  done(key: OwnerChecklistKey): boolean { return !!this.doneMap().get(key); }

  private initialTab(): OwnerTab {
    const t = this.route.snapshot.queryParamMap.get('tab') as OwnerTab | null;
    return t && TABS.some((x) => x.id === t) ? t : 'overview';
  }

  setTab(t: OwnerTab): void {
    this.tab.set(t);
    // Keep the tab in the URL so a reload / shared link lands on it.
    this.router.navigate([], { relativeTo: this.route, queryParams: { tab: t === 'overview' ? null : t }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  reload(): void {
    this.loading.set(true);
    this.error.set(null);
    this.svc.details(this.id).subscribe({
      next: (d) => { this.details.set(d); this.loading.set(false); },
      error: (e) => { this.error.set(apiErrorMessage(e, 'Could not load this owner.')); this.loading.set(false); },
    });
  }

  onSaved(d: OwnerDetails, msg: string): void {
    this.details.set(d);
    this.flash(msg);
  }

  setStatus(status: 'ACTIVE' | 'SUSPENDED'): void {
    this.acting.set(true);
    this.actionError.set(null);
    this.svc.setStatus(this.id, status).subscribe({
      next: () => {
        this.acting.set(false);
        // V3_051 — suspension is of the OWNER role: their resident side (stays, payments) is untouched.
        const alsoResident = this.alsoRoles().length > 0;
        this.flash(status === 'SUSPENDED'
          ? (alsoResident
            ? 'Owner access suspended. Their Owner app sessions were revoked; their stays as a resident are not affected.'
            : 'Owner suspended. Their sessions were revoked.')
          : 'Owner reactivated.');
        this.reload();
      },
      error: (e) => { this.acting.set(false); this.actionError.set(apiErrorMessage(e, 'Could not apply that change.')); },
    });
  }

  private flash(msg: string): void {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(null), 5000);
  }
}
