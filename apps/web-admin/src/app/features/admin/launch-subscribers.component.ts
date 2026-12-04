import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import {
  LaunchInterest, LaunchSubscriber, LaunchSubscriberSummary, LaunchSubscribersService,
} from '../../core/data/launch-subscribers.service';
import { apiErrorMessage } from '../../core/http/api-error';
import { IconComponent } from '../../shared/components/icon.component';

const PAGE_SIZE = 25;
const EXPORT_PAGE = 100;

/** A CSV cell: quoted, and never read by a spreadsheet as a formula. */
export function csvCell(v: string | null | undefined): string {
  let s = v ?? '';
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(rows: LaunchSubscriber[]): string {
  const head = ['Signed up', 'Interest', 'Name', 'Email', 'Mobile', 'City', 'Source'];
  const body = rows.map((r) => [r.createdAt, r.interest, r.name, r.email, r.phone, r.city, r.source].map(csvCell).join(','));
  return [head.map(csvCell).join(','), ...body].join('\r\n');
}

/**
 * Launch subscribers — the "Notify me" sign-ups from the zurapo.com launch page.
 * SUPER_ADMIN only (LAUNCH_SUBSCRIBERS). Read-only, with a CSV export of the
 * current filter for the launch announcement.
 */
@Component({
  selector: 'os-launch-subscribers',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, IconComponent],
  template: `
    <div class="p-4 sm:p-6 max-w-[1200px] mx-auto">
      <header class="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p class="text-[11px] font-semibold tracking-wider text-accent uppercase">Growth</p>
          <h1 class="text-2xl font-bold text-content">Launch subscribers</h1>
          <p class="text-sm text-muted mt-1">People who asked to be told when Zurapo launches, from the "Notify me" form on zurapo.com.</p>
        </div>
        <button (click)="exportCsv()" [disabled]="exporting() || total() === 0" data-testid="export-csv"
                class="h-10 px-4 rounded-lg border border-border bg-panel text-content text-sm font-semibold shrink-0 disabled:opacity-50 inline-flex items-center gap-2">
          <os-icon name="download" [size]="18" /> {{ exporting() ? 'Exporting…' : 'Export CSV' }}
        </button>
      </header>

      @if (summary(); as s) {
        <div class="grid grid-cols-3 gap-3 mb-5" data-testid="summary">
          <div class="rounded-xl border border-border bg-panel p-4">
            <p class="text-[12px] text-muted">All sign-ups</p>
            <p class="text-2xl font-bold text-content" data-testid="sum-total">{{ s.total }}</p>
          </div>
          <div class="rounded-xl border border-border bg-panel p-4">
            <p class="text-[12px] text-muted">Looking for a stay</p>
            <p class="text-2xl font-bold text-content" data-testid="sum-residents">{{ s.residents }}</p>
          </div>
          <div class="rounded-xl border border-border bg-panel p-4">
            <p class="text-[12px] text-muted">Property owners</p>
            <p class="text-2xl font-bold text-content" data-testid="sum-owners">{{ s.owners }}</p>
          </div>
        </div>
      }

      <div class="mb-4 flex flex-wrap items-center gap-3">
        <div class="inline-flex rounded-lg border border-border bg-panel p-1" role="tablist">
          @for (f of filters; track f.value) {
            <button role="tab" (click)="setInterest(f.value)" [attr.aria-selected]="interest() === f.value"
                    [attr.data-testid]="'filter-' + (f.value || 'all')"
                    class="h-8 px-3 rounded-md text-[13px] font-semibold"
                    [class]="interest() === f.value ? 'bg-accent text-white' : 'text-muted'">{{ f.label }}</button>
          }
        </div>
        <form (ngSubmit)="applySearch()" class="flex-1 min-w-[220px] flex gap-2">
          <input [(ngModel)]="searchText" name="search" data-testid="search" placeholder="Search email, mobile, name or city"
                 class="flex-1 h-10 px-3 rounded-lg border border-border bg-panel text-sm text-content" />
          <button type="submit" class="h-10 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Search</button>
        </form>
      </div>

      @if (exportError(); as ee) { <p class="mb-3 text-sm text-danger" data-testid="export-error">{{ ee }}</p> }

      @if (loading()) {
        <div class="rounded-xl border border-border bg-panel p-10 text-center" data-testid="subs-loading">
          <p class="text-sm text-muted">Loading sign-ups…</p>
        </div>
      } @else if (error(); as err) {
        <div class="rounded-xl border border-danger/40 bg-danger-subtle p-8 text-center" data-testid="subs-error">
          <os-icon name="error" [size]="28" />
          <p class="mt-2 text-sm font-semibold text-content">The sign-ups could not be loaded.</p>
          <p class="text-sm text-muted">{{ err }}</p>
          <button (click)="reload()" class="mt-4 h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Try again</button>
        </div>
      } @else if (rows().length === 0) {
        <div class="rounded-xl border border-border bg-panel p-10 text-center" data-testid="subs-empty">
          <p class="text-sm font-semibold text-content">{{ filtered() ? 'No sign-ups match this filter.' : 'No sign-ups yet.' }}</p>
          @if (!filtered()) { <p class="text-sm text-muted mt-1">They appear here as soon as someone uses "Notify me" on zurapo.com.</p> }
        </div>
      } @else {
        <div class="rounded-xl border border-border bg-panel overflow-x-auto" data-testid="subs-list">
          <table class="w-full text-sm">
            <thead class="bg-canvas text-[11px] uppercase text-faint">
              <tr>
                <th class="text-left px-4 py-2.5">Contact</th>
                <th class="text-left px-4 py-2.5">Interest</th>
                <th class="text-left px-4 py-2.5">City</th>
                <th class="text-left px-4 py-2.5">Signed up</th>
              </tr>
            </thead>
            <tbody>
              @for (s of rows(); track s.id) {
                <tr class="border-t border-border" [attr.data-testid]="'sub-' + s.id">
                  <td class="px-4 py-3">
                    <p class="font-medium text-content">{{ s.name || '—' }}</p>
                    <p class="text-[12px] text-muted">{{ contact(s) }}</p>
                  </td>
                  <td class="px-4 py-3">
                    <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                          [class]="s.interest === 'OWNER' ? 'bg-warning-subtle text-warning' : 'bg-success-subtle text-success'">
                      {{ s.interest === 'OWNER' ? 'Owner' : 'Resident' }}
                    </span>
                  </td>
                  <td class="px-4 py-3 text-[13px] text-muted">{{ s.city || '—' }}</td>
                  <td class="px-4 py-3 text-[13px] text-muted">{{ s.createdAt | date: 'd MMM y, HH:mm' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <div class="flex items-center justify-between mt-4">
          <p class="text-[13px] text-muted" data-testid="subs-count">{{ total() }} sign-up(s) · page {{ page() }} of {{ pages() }}</p>
          <div class="flex gap-2">
            <button (click)="go(page() - 1)" [disabled]="page() <= 1" data-testid="prev-page"
                    class="h-9 px-3 rounded-lg border border-border text-[13px] text-content disabled:opacity-40">Previous</button>
            <button (click)="go(page() + 1)" [disabled]="page() >= pages()" data-testid="next-page"
                    class="h-9 px-3 rounded-lg border border-border text-[13px] text-content disabled:opacity-40">Next</button>
          </div>
        </div>
      }
    </div>
  `,
})
export class LaunchSubscribersComponent {
  private readonly svc = inject(LaunchSubscribersService);

  protected readonly filters: { value: LaunchInterest | ''; label: string }[] = [
    { value: '', label: 'All' }, { value: 'RESIDENT', label: 'Residents' }, { value: 'OWNER', label: 'Owners' },
  ];

  readonly rows = signal<LaunchSubscriber[]>([]);
  readonly summary = signal<LaunchSubscriberSummary | null>(null);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly interest = signal<LaunchInterest | ''>('');
  readonly search = signal('');
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly exporting = signal(false);
  readonly exportError = signal<string | null>(null);
  protected searchText = '';

  readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  readonly filtered = computed(() => !!this.interest() || !!this.search());

  constructor() { this.reload(); }

  contact(s: LaunchSubscriber): string {
    return [s.email, s.phone].filter(Boolean).join(' · ');
  }

  reload(): void {
    this.loading.set(true);
    this.error.set(null);
    this.svc.list({ page: this.page(), limit: PAGE_SIZE, interest: this.interest(), search: this.search() }).subscribe({
      next: (res) => {
        this.rows.set(res.data?.items ?? []);
        this.summary.set(res.data?.summary ?? null);
        this.total.set(res.meta?.total ?? 0);
        this.loading.set(false);
      },
      error: (e) => { this.error.set(apiErrorMessage(e, 'Could not load the sign-ups.')); this.loading.set(false); },
    });
  }

  setInterest(v: LaunchInterest | ''): void {
    this.interest.set(v);
    this.page.set(1);
    this.reload();
  }

  applySearch(): void {
    this.search.set(this.searchText.trim());
    this.page.set(1);
    this.reload();
  }

  go(page: number): void {
    if (page < 1 || page > this.pages()) return;
    this.page.set(page);
    this.reload();
  }

  /** Every row of the current filter, fetched a page at a time, as a CSV download. */
  async exportCsv(): Promise<void> {
    this.exporting.set(true);
    this.exportError.set(null);
    try {
      const all: LaunchSubscriber[] = [];
      for (let p = 1; ; p++) {
        const res = await firstValueFrom(this.svc.list({ page: p, limit: EXPORT_PAGE, interest: this.interest(), search: this.search() }));
        const items = res.data?.items ?? [];
        all.push(...items);
        if (items.length < EXPORT_PAGE || all.length >= (res.meta?.total ?? 0)) break;
      }
      const blob = new Blob([toCsv(all)], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `zurapo-launch-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      this.exportError.set(apiErrorMessage(e, 'Could not export the sign-ups.'));
    } finally {
      this.exporting.set(false);
    }
  }
}
