import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { GateStaffMember, GateStaffService } from '../../core/data/visitors.service';
import { SessionStore } from '../../core/auth/session.store';
import { apiErrorMessage } from '../../core/http/api-error';
import { IconComponent } from '../../shared/components/icon.component';

const ROLE_LABEL: Record<string, string> = { CARETAKER: 'Caretaker', SECURITY: 'Security' };

/**
 * A-G14 — the caretakers and security staff who work at this property. Gate staff
 * see, scan and check in visitors ONLY at the properties listed here. Shown to
 * SUPER / OPS admins (COMMUNITY_OPERATIONS); the backend enforces the same rule.
 */
@Component({
  selector: 'os-gate-staff-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    @if (allowed) {
      <div class="bg-panel border border-border rounded-[16px] p-5 mt-4" data-testid="gate-staff">
        <h3 class="text-base font-semibold text-content">Gate staff</h3>
        <p class="text-[13px] text-content-secondary mt-1 mb-4">
          Caretakers and security staff see and check in visitors only at the properties they are added to.
        </p>

        @if (loading()) {
          <p class="text-sm text-content-secondary" data-testid="gate-staff-loading">Loading…</p>
        } @else if (loadError()) {
          <p class="text-sm text-danger flex items-center gap-1.5" data-testid="gate-staff-error">
            <os-icon name="error" [size]="15" /> {{ loadError() }}
            <button type="button" class="underline ml-1" (click)="load()">Try again</button>
          </p>
        } @else if (!staff().length) {
          <p class="text-sm text-content-secondary" data-testid="gate-staff-empty">No gate staff yet. Nobody can scan visitor passes here except the owner, managers and admins.</p>
        } @else {
          <ul class="divide-y divide-border border border-border rounded-xl">
            @for (m of staff(); track m.userId) {
              <li class="flex items-center gap-3 px-4 py-3" [attr.data-testid]="'gate-staff-' + m.userId">
                <div class="flex-1 min-w-0">
                  <p class="text-sm font-medium text-content truncate">{{ m.name || 'No name yet' }}</p>
                  <p class="text-[13px] text-content-secondary">{{ roleLabel(m.role) }} · {{ m.phone }}@if (m.status !== 'ACTIVE') { · <span class="text-danger">{{ m.status.toLowerCase() }}</span> }</p>
                </div>
                @if (confirming() === m.userId) {
                  <span class="text-[13px] text-content-secondary">Remove?</span>
                  <button type="button" class="text-[13px] font-medium text-danger" [disabled]="busy()" (click)="remove(m)" data-testid="gate-staff-confirm">Yes, remove</button>
                  <button type="button" class="text-[13px] text-content-secondary" (click)="confirming.set(null)">Keep</button>
                } @else {
                  <button type="button" class="text-[13px] font-medium text-content-secondary hover:text-danger" (click)="confirming.set(m.userId)" data-testid="gate-staff-remove">Remove</button>
                }
              </li>
            }
          </ul>
        }

        <form class="flex flex-wrap items-end gap-2 mt-4" (submit)="$event.preventDefault(); assign()" data-testid="gate-staff-form">
          <label class="flex-1 min-w-[200px]">
            <span class="block text-[13px] text-content-secondary mb-1">Add by phone number</span>
            <input class="fld" name="phone" inputmode="numeric" maxlength="10" placeholder="10-digit mobile"
                   [value]="phone()" (input)="phone.set($any($event.target).value)" data-testid="gate-staff-phone" />
          </label>
          <button type="submit" class="h-10 px-4 rounded-lg bg-[var(--primary-container)] text-white text-sm font-medium disabled:opacity-50"
                  [disabled]="busy()" data-testid="gate-staff-add">Add</button>
        </form>
        <p class="text-[12px] text-content-secondary mt-1.5">The account must already have the Caretaker or Security role.</p>
        @if (actionError()) {
          <p class="text-[13px] text-danger flex items-center gap-1.5 mt-2" data-testid="gate-staff-action-error"><os-icon name="error" [size]="15" /> {{ actionError() }}</p>
        }
      </div>
    }
  `,
  styles: [`
    .fld { width:100%; height:40px; padding:0 12px; border-radius:8px; border:1px solid var(--border);
      background:var(--panel); font-size:14px; color:var(--text-primary); outline:none; }
    .fld:focus { border-color:var(--accent); box-shadow:0 0 0 2px color-mix(in srgb, var(--accent) 15%, transparent); }
  `],
})
export class GateStaffCardComponent {
  readonly propertyId = input.required<string>();

  private readonly svc = inject(GateStaffService);
  protected readonly allowed = inject(SessionStore).hasCapability('COMMUNITY_OPERATIONS');

  protected readonly staff = signal<GateStaffMember[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly confirming = signal<string | null>(null);
  protected readonly phone = signal('');

  constructor() {
    effect(() => { if (this.allowed && this.propertyId()) this.load(); }, { allowSignalWrites: true });
  }

  protected roleLabel(role: string): string { return ROLE_LABEL[role] ?? role; }

  load(): void {
    this.loading.set(true); this.loadError.set(null);
    this.svc.list(this.propertyId()).subscribe({
      next: (rows) => { this.staff.set(rows ?? []); this.loading.set(false); },
      error: (e) => { this.loading.set(false); this.loadError.set(apiErrorMessage(e, 'Could not load gate staff.')); },
    });
  }

  assign(): void {
    const phone = this.phone().trim();
    if (!/^[6-9]\d{9}$/.test(phone)) { this.actionError.set('Enter a 10-digit mobile number.'); return; }
    this.busy.set(true); this.actionError.set(null);
    this.svc.assign(this.propertyId(), phone).subscribe({
      next: (rows) => { this.staff.set(rows ?? []); this.phone.set(''); this.busy.set(false); },
      error: (e) => { this.busy.set(false); this.actionError.set(apiErrorMessage(e, 'Could not add this person.')); },
    });
  }

  remove(m: GateStaffMember): void {
    this.busy.set(true); this.actionError.set(null);
    this.svc.remove(this.propertyId(), m.userId).subscribe({
      next: (rows) => { this.staff.set(rows ?? []); this.confirming.set(null); this.busy.set(false); },
      error: (e) => { this.busy.set(false); this.confirming.set(null); this.actionError.set(apiErrorMessage(e, 'Could not remove this person.')); },
    });
  }
}
