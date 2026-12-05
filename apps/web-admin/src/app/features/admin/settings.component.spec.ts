import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { SettingsComponent } from './settings.component';
import { environment } from '../../../environments/environment';

const API = environment.apiBase;
const ok = (data: unknown) => ({ success: true, data, meta: null, errors: [] });
const fail = (code: string, message: string) => ({ success: false, data: null, meta: null, errors: [{ code, message }] });

/** V3_055 — an admin adds and verifies their own e-mail (campaign test copies go there). */
describe('SettingsComponent — email address', () => {
  let http: HttpTestingController;
  const setup = (email: { email: string | null; verified: boolean; pendingEmail?: string | null }) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(SettingsComponent);
    f.detectChanges();
    http.expectOne(`${API}/users/me/profile`).flush(ok({ fullName: 'Super Admin', phone: '+919800000000' }));
    http.expectOne(`${API}/users/me`).flush(ok({ id: 'u-1' }));
    http.expectOne(`${API}/users/me/email`).flush(ok({ verifiedAt: null, pendingEmail: null, ...email }));
    return f;
  };
  const el = (f: { nativeElement: HTMLElement }, id: string) => (f.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const settle = async (f: { detectChanges: () => void; whenStable: () => Promise<unknown> }) => { await f.whenStable(); f.detectChanges(); };
  const type = (f: { nativeElement: HTMLElement }, v: string) => {
    const i = el(f, 'email-input') as HTMLInputElement; i.value = v; i.dispatchEvent(new Event('input'));
  };
  afterEach(() => http?.verify());

  it('no address yet: sends a link to the typed address', async () => {
    const f = setup({ email: null, verified: false });
    await settle(f);
    expect(el(f, 'email-status')!.textContent).toContain('No email address yet');
    type(f, ' Me+Admin@Example.com ');
    el(f, 'email-send')!.click();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === `${API}/users/me/email/verification`);
    expect(req.request.body).toEqual({ email: 'me+admin@example.com' });
    req.flush(ok({ email: 'me+admin@example.com', expiresAt: '2026-12-06T12:00:00Z', resendAfterSeconds: 60 }));
    await settle(f);
    http.expectOne(`${API}/users/me/email`).flush(ok({ email: null, verified: false, verifiedAt: null, pendingEmail: 'me+admin@example.com' }));
    await settle(f);
    expect(el(f, 'email-sent')!.textContent).toContain('Link sent to me+admin@example.com');
    expect(el(f, 'email-pending')!.textContent).toContain('me+admin@example.com');
  });

  it('an unverified address on file: re-sends for that address without changing it', async () => {
    const f = setup({ email: 'ops@example.com', verified: false });
    await settle(f);
    expect(el(f, 'email-status')!.textContent).toContain('Not verified');
    el(f, 'email-send')!.click();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === `${API}/users/me/email/verification`);
    expect(req.request.body).toEqual({});
    req.flush(ok({ email: 'ops@example.com', expiresAt: '2026-12-06T12:00:00Z', resendAfterSeconds: 60 }));
    await settle(f);
    http.expectOne(`${API}/users/me/email`).flush(ok({ email: 'ops@example.com', verified: false, verifiedAt: null, pendingEmail: null }));
    await settle(f);
    expect(el(f, 'email-sent')).toBeTruthy();
  });

  it('shows a verified address, and the backend’s reason when a link is refused', async () => {
    const f = setup({ email: 'ops@example.com', verified: true });
    await settle(f);
    expect(el(f, 'email-status')!.textContent).toContain('Verified');
    type(f, 'taken@example.com');
    el(f, 'email-send')!.click();
    http.expectOne((r) => r.method === 'POST' && r.url === `${API}/users/me/email/verification`)
      .flush(fail('EMAIL_ALREADY_REGISTERED', 'This email address is used by another account.'), { status: 409, statusText: 'Conflict' });
    await settle(f);
    expect(el(f, 'email-error')!.textContent).toContain('used by another account');
  });

  it('a malformed address is caught before anything is sent', async () => {
    const f = setup({ email: null, verified: false });
    await settle(f);
    type(f, 'not-an-address');
    el(f, 'email-send')!.click();
    await settle(f);
    expect(el(f, 'email-error')!.textContent).toContain('valid email');
  });

  it('saving the profile sends only the name', async () => {
    const f = setup({ email: null, verified: false });
    await settle(f);
    (f.componentInstance as unknown as { save: () => void }).save();
    const req = http.expectOne((r) => r.method === 'PUT' && r.url === `${API}/users/me/profile`);
    expect(req.request.body).toEqual({ fullName: 'Super Admin' });
    req.flush(ok({}));
  });
});
