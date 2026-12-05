import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api/api.service';
import { apiErrorMessage } from '../../core/http/api-error';
import { IconComponent } from '../../shared/components/icon.component';

type State = 'working' | 'verified' | 'failed';

/**
 * Opens an e-mail verification link (`/verify-email?token=…`, V3_055). Works
 * signed out: the token is the proof. The token is taken out of the address bar
 * at once so it does not stay in the browser history.
 */
@Component({
  selector: 'os-verify-email',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent],
  template: `
    <div class="max-w-sm w-full">
      @switch (state()) {
        @case ('working') {
          <h2 class="text-2xl font-semibold text-content" data-testid="verify-working">Checking your link…</h2>
        }
        @case ('verified') {
          <div class="w-12 h-12 rounded-full bg-success-subtle text-success flex items-center justify-center mb-4">
            <os-icon name="check" [size]="26" />
          </div>
          <h2 class="text-2xl font-semibold text-content" data-testid="verify-ok">Email verified</h2>
          <p class="text-sm text-muted mt-2">It’s now the address on your Zurapo Admin account. Test copies of e-mail campaigns will go there.</p>
          <a routerLink="/communication/campaigns" class="mt-6 inline-flex h-10 items-center px-4 rounded-lg bg-accent text-white text-sm font-semibold">Go to Email campaigns</a>
        }
        @case ('failed') {
          <h2 class="text-2xl font-semibold text-content" data-testid="verify-failed">This link didn’t work</h2>
          <p class="text-sm text-muted mt-2" role="alert">{{ error() }}</p>
          <a routerLink="/admin/settings" class="mt-6 inline-flex h-10 items-center px-4 rounded-lg border border-border text-sm font-semibold text-content">Open Settings</a>
        }
      }
    </div>
  `,
})
export class VerifyEmailComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly state = signal<State>('working');
  readonly error = signal('');

  async ngOnInit(): Promise<void> {
    const token = this.route.snapshot.queryParamMap.get('token') ?? '';
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    if (!token) {
      this.fail('The link is incomplete. Open it again from the e-mail, or send a new one from Settings.');
      return;
    }
    try {
      // The public answer carries no address (the link alone shouldn't reveal it).
      await firstValueFrom(this.api.post<{ verified: true }>('/email-verification/confirm', { token }));
      this.state.set('verified');
    } catch (e) {
      this.fail(apiErrorMessage(e, 'This link is not valid any more. Send a new one from Settings.'));
    }
  }

  private fail(message: string): void {
    this.error.set(message);
    this.state.set('failed');
  }
}
