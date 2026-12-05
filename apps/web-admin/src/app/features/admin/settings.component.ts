import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { catchError, firstValueFrom, of } from 'rxjs';
import { ApiService } from '../../core/api/api.service';
import { apiErrorMessage } from '../../core/http/api-error';
import { ThemeService } from '../../core/theme/theme.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { IconComponent } from '../../shared/components/icon.component';
import { AvatarUploadComponent } from '../../shared/components/avatar-upload.component';

interface Profile { fullName?: string; email?: string; phone?: string; [k: string]: unknown }
interface Me { id: string; phone?: string | null; avatarUrl?: string | null; [k: string]: unknown }
/** GET /users/me/email (V3_053; admins since V3_055). */
export interface MyEmail { email: string | null; verified: boolean; verifiedAt: string | null; pendingEmail: string | null }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'os-settings',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, PageHeaderComponent, IconComponent, AvatarUploadComponent],
  template: `
    <os-page-header eyebrow="Administration" title="Settings"
      subtitle="Manage your profile and workspace preferences." />

    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <!-- Profile -->
      <div class="lg:col-span-2 bg-panel border border-border rounded-[16px] p-5">
        <h3 class="text-base font-semibold text-content mb-4">Profile</h3>
        @if (me(); as m) {
          <div class="flex items-center gap-4 mb-5">
            <os-avatar-upload entityType="resident" scope="resident-avatar"
              [entityId]="m.id" [name]="form.fullName ?? 'Me'" [size]="64" [initialUrl]="m.avatarUrl ?? null" />
            <div><p class="text-sm font-medium text-content">Profile photo</p>
              <p class="text-xs text-muted">JPG, PNG or WebP, up to 4 MB.</p></div>
          </div>
        }
        <div class="grid sm:grid-cols-2 gap-4">
          <label class="block"><span class="text-[12px] font-medium text-muted">Full name</span>
            <input [(ngModel)]="form.fullName" class="field mt-1.5" /></label>
          <label class="block"><span class="text-[12px] font-medium text-muted">Phone</span>
            <input [value]="form.phone || me()?.phone || ''" class="field mt-1.5" readonly disabled /></label>
        </div>
        <div class="flex items-center gap-3 mt-5">
          <button (click)="save()" class="h-10 px-4 rounded-lg bg-accent text-white text-sm font-semibold hover:bg-accent-hover transition">Save changes</button>
          @if (msg()) { <span class="text-xs text-success flex items-center gap-1"><os-icon name="check" [size]="14" /> {{ msg() }}</span> }
          @if (saveError()) { <span class="text-xs text-danger" role="alert">{{ saveError() }}</span> }
        </div>

        <!-- E-mail address (verified by link) -->
        <div class="mt-6 pt-5 border-t border-border" data-testid="email-card">
          <h3 class="text-base font-semibold text-content">Email address</h3>
          <p class="text-xs text-muted mt-1">Test copies of e-mail campaigns go here. We send a link to confirm the address; it changes only once you open the link.</p>
          @if (emailStatus(); as st) {
            <p class="text-sm text-content mt-3" data-testid="email-status">
              @if (st.email) {
                {{ st.email }}
                @if (st.verified) { <span class="ml-2 text-xs font-semibold text-success">Verified</span> }
                @else { <span class="ml-2 text-xs font-semibold text-warning">Not verified</span> }
              } @else { <span class="text-muted">No email address yet.</span> }
            </p>
            @if (st.pendingEmail) {
              <p class="text-xs text-muted mt-1" data-testid="email-pending">Waiting for you to open the link sent to {{ st.pendingEmail }}.</p>
            }
          }
          <div class="flex flex-col sm:flex-row gap-2 mt-3">
            <input [(ngModel)]="newEmail" type="email" autocomplete="email" placeholder="you@example.com"
                   class="field sm:max-w-sm" aria-label="Email address" data-testid="email-input" />
            <button (click)="sendLink()" [disabled]="linkBusy()" data-testid="email-send"
                    class="h-10 px-4 rounded-lg border border-border text-sm font-semibold text-content disabled:opacity-50">Send verification link</button>
          </div>
          @if (linkMsg()) { <p class="text-xs text-success mt-2" data-testid="email-sent">{{ linkMsg() }}</p> }
          @if (linkError()) { <p class="text-xs text-danger mt-2" role="alert" data-testid="email-error">{{ linkError() }}</p> }
        </div>
      </div>

      <!-- Preferences -->
      <div class="bg-panel border border-border rounded-[16px] p-5">
        <h3 class="text-base font-semibold text-content mb-4">Appearance</h3>
        <div class="flex items-center justify-between">
          <div><p class="text-sm font-medium text-content">Dark mode</p><p class="text-xs text-muted">Switch the workspace theme</p></div>
          <button (click)="theme.toggle()" class="w-12 h-7 rounded-full transition relative" [class]="theme.isDark() ? 'bg-accent' : 'bg-border-strong'">
            <span class="absolute top-1 w-5 h-5 rounded-full bg-white transition-all" [class]="theme.isDark() ? 'left-6' : 'left-1'"></span>
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .field { width:100%; height:40px; padding:0 12px; border-radius:8px; border:1px solid var(--border);
      background:var(--panel); font-size:14px; color:var(--text-primary); outline:none; transition:all .15s; }
    .field:focus { border-color:var(--accent); box-shadow:0 0 0 2px color-mix(in srgb, var(--accent) 15%, transparent); }
  `],
})
export class SettingsComponent {
  private readonly api = inject(ApiService);
  protected readonly theme = inject(ThemeService);

  private readonly loaded = toSignal(
    this.api.get<Profile>('/users/me/profile').pipe(catchError(() => of<Profile>({}))),
    { initialValue: {} as Profile },
  );
  /** Self identity (id + avatar) for the profile-photo uploader. */
  readonly me = toSignal(
    this.api.get<Me>('/users/me').pipe(catchError(() => of(null))),
    { initialValue: null as Me | null },
  );
  protected form: Profile = {};
  readonly msg = signal<string | null>(null);
  readonly saveError = signal<string | null>(null);

  readonly emailStatus = signal<MyEmail | null>(null);
  protected newEmail = '';
  readonly linkBusy = signal(false);
  readonly linkMsg = signal<string | null>(null);
  readonly linkError = signal<string | null>(null);

  constructor() {
    effect(() => { this.form = { ...this.loaded() }; });
    void this.loadEmail();
  }

  /** Only the name is editable here: the phone is the sign-in identity, the e-mail is verified below. */
  save(): void {
    this.msg.set(null);
    this.saveError.set(null);
    this.api.put('/users/me/profile', { fullName: (this.form.fullName ?? '').trim() || undefined }).subscribe({
      next: () => this.msg.set('Profile saved.'),
      error: (e) => this.saveError.set(apiErrorMessage(e, 'The profile could not be saved. Try again.')),
    });
  }

  private async loadEmail(): Promise<void> {
    try {
      const st = await firstValueFrom(this.api.get<MyEmail>('/users/me/email'));
      this.emailStatus.set(st);
      if (!this.newEmail) this.newEmail = st.pendingEmail ?? st.email ?? '';
    } catch { this.emailStatus.set(null); }
  }

  async sendLink(): Promise<void> {
    this.linkMsg.set(null);
    this.linkError.set(null);
    const typed = this.newEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(typed)) { this.linkError.set('Enter a valid email address.'); return; }
    const current = (this.emailStatus()?.email ?? '').toLowerCase();
    this.linkBusy.set(true);
    try {
      const r = await firstValueFrom(this.api.post<{ email: string }>('/users/me/email/verification', typed === current ? {} : { email: typed }));
      this.linkMsg.set(`Link sent to ${r.email}. Open it within 24 hours.`);
      await this.loadEmail();
    } catch (e) {
      this.linkError.set(apiErrorMessage(e, 'The link could not be sent. Try again.'));
    } finally { this.linkBusy.set(false); }
  }
}
