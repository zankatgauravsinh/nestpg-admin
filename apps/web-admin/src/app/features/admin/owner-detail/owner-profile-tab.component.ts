import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AdminOwnersService, OwnerDetails, OwnerProfile, OwnerProfileUpdate,
} from '../../../core/data/admin-owners.service';
import { apiErrorMessage } from '../../../core/http/api-error';

type Form = Record<keyof OwnerProfile, string> & { email: string };

const FIELDS: (keyof OwnerProfile)[] = [
  'fullName', 'dateOfBirth', 'gender', 'addressLine1', 'city', 'state', 'pincode',
  'occupation', 'emergencyContactName', 'emergencyContactPhone',
];

/**
 * The owner's profile, edited on their behalf. Only changed fields are sent
 * (the server records their names, not values). The login phone is shown but
 * never editable: it is the owner's identity and where their sign-in code goes.
 */
@Component({
  selector: 'os-owner-profile-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <form (ngSubmit)="save()" class="rounded-xl border border-border bg-panel p-5 space-y-5" data-testid="profile-form">
      <section>
        <h2 class="text-base font-semibold text-content">Contact</h2>
        <div class="grid sm:grid-cols-2 gap-3 mt-3">
          <label class="text-[13px] text-muted">Full name
            <input [(ngModel)]="f.fullName" name="fullName" data-testid="pf-fullName" maxlength="100" class="fld" />
          </label>
          <label class="text-[13px] text-muted">Email
            <input [(ngModel)]="f.email" name="email" type="email" data-testid="pf-email" maxlength="255" class="fld" placeholder="owner@example.com" />
          </label>
          <div class="text-[13px] text-muted">Login phone
            <div class="fld flex items-center bg-canvas text-content" data-testid="pf-phone">{{ details().owner.phone }}</div>
            <p class="text-[11px] text-faint mt-1">Can't be changed here — it's how the owner signs in.</p>
          </div>
        </div>
      </section>

      <section>
        <h2 class="text-base font-semibold text-content">Personal</h2>
        <div class="grid sm:grid-cols-3 gap-3 mt-3">
          <label class="text-[13px] text-muted">Date of birth
            <input [(ngModel)]="f.dateOfBirth" name="dateOfBirth" type="date" data-testid="pf-dateOfBirth" class="fld" />
          </label>
          <label class="text-[13px] text-muted">Gender
            <select [(ngModel)]="f.gender" name="gender" data-testid="pf-gender" class="fld">
              <option value="">Not set</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
              <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
            </select>
          </label>
          <label class="text-[13px] text-muted">Occupation
            <input [(ngModel)]="f.occupation" name="occupation" maxlength="100" class="fld" />
          </label>
        </div>
      </section>

      <section>
        <h2 class="text-base font-semibold text-content">Address</h2>
        <div class="grid sm:grid-cols-4 gap-3 mt-3">
          <label class="text-[13px] text-muted sm:col-span-4">Address
            <input [(ngModel)]="f.addressLine1" name="addressLine1" maxlength="255" class="fld" />
          </label>
          <label class="text-[13px] text-muted sm:col-span-2">City
            <input [(ngModel)]="f.city" name="city" data-testid="pf-city" maxlength="100" class="fld" />
          </label>
          <label class="text-[13px] text-muted">State
            <input [(ngModel)]="f.state" name="state" maxlength="100" class="fld" />
          </label>
          <label class="text-[13px] text-muted">Pincode
            <input [(ngModel)]="f.pincode" name="pincode" data-testid="pf-pincode" inputmode="numeric" maxlength="6" class="fld" />
          </label>
        </div>
      </section>

      <section>
        <h2 class="text-base font-semibold text-content">Emergency contact</h2>
        <div class="grid sm:grid-cols-2 gap-3 mt-3">
          <label class="text-[13px] text-muted">Name
            <input [(ngModel)]="f.emergencyContactName" name="emergencyContactName" maxlength="100" class="fld" />
          </label>
          <label class="text-[13px] text-muted">Phone
            <input [(ngModel)]="f.emergencyContactPhone" name="emergencyContactPhone" inputmode="numeric" maxlength="10" class="fld" />
          </label>
        </div>
      </section>

      <div class="flex items-center gap-3 pt-2 border-t border-border">
        <button type="submit" [disabled]="saving()" data-testid="pf-save"
                class="h-10 px-4 rounded-lg bg-accent text-white text-sm font-semibold disabled:opacity-60">
          {{ saving() ? 'Saving…' : 'Save changes' }}
        </button>
        <button type="button" (click)="reset()" [disabled]="saving()" class="h-10 px-4 rounded-lg border border-border text-sm text-content">Discard</button>
        @if (error(); as e) { <p class="text-sm text-danger" data-testid="pf-error">{{ e }}</p> }
        @if (info(); as i) { <p class="text-sm text-muted" data-testid="pf-info">{{ i }}</p> }
      </div>
    </form>
  `,
  styles: [`
    .fld { display:block; margin-top:4px; width:100%; height:40px; padding:0 12px; border-radius:8px; border:1px solid var(--border); background:var(--panel); font-size:14px; color:var(--text-primary); outline:none; transition:all .15s; }
    .fld:focus { border-color:var(--accent); box-shadow:0 0 0 2px color-mix(in srgb, var(--accent) 15%, transparent); }
  `],
})
export class OwnerProfileTabComponent {
  private readonly svc = inject(AdminOwnersService);

  readonly details = input.required<OwnerDetails>();
  readonly saved = output<OwnerDetails>();

  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly info = signal<string | null>(null);
  protected f: Form = this.blank();

  constructor() {
    // Refill the form whenever a fresh record arrives (first load, after a save).
    effect(() => { this.details(); this.reset(); });
  }

  private blank(): Form {
    return Object.fromEntries([...FIELDS, 'email'].map((k) => [k, ''])) as Form;
  }

  reset(): void {
    const d = this.details();
    const f = this.blank();
    for (const k of FIELDS) f[k] = d.profile[k] ?? '';
    f.email = d.owner.email ?? '';
    this.f = f;
    this.error.set(null);
  }

  /** Only what changed. A cleared field is sent as null (email as ''), which the server clears. */
  private changes(): OwnerProfileUpdate {
    const d = this.details();
    const out: OwnerProfileUpdate = {};
    for (const k of FIELDS) {
      const next = (this.f[k] ?? '').trim();
      if (next !== (d.profile[k] ?? '')) out[k] = next === '' ? null : next;
    }
    const email = this.f.email.trim().toLowerCase();
    if (email !== (d.owner.email ?? '')) out.email = email;
    return out;
  }

  private invalid(c: OwnerProfileUpdate): string | null {
    if (c.pincode && !/^\d{6}$/.test(c.pincode)) return 'Pincode must be 6 digits.';
    if (c.emergencyContactPhone && !/^[6-9]\d{9}$/.test(c.emergencyContactPhone)) return 'Emergency contact must be a 10-digit Indian mobile number.';
    if (c.email && !/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(c.email)) return 'That email address doesn’t look right.';
    if (c.fullName === null) return 'The owner needs a name.';
    return null;
  }

  save(): void {
    const c = this.changes();
    this.info.set(null);
    if (!Object.keys(c).length) { this.info.set('Nothing to save.'); return; }
    const bad = this.invalid(c);
    if (bad) { this.error.set(bad); return; }
    this.saving.set(true);
    this.error.set(null);
    this.svc.updateProfile(this.details().owner.id, c).subscribe({
      next: (d) => { this.saving.set(false); this.saved.emit(d); },
      error: (e) => { this.saving.set(false); this.error.set(apiErrorMessage(e, 'Could not save the profile.')); },
    });
  }
}
