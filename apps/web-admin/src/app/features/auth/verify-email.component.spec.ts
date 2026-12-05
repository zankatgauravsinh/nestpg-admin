import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { VerifyEmailComponent } from './verify-email.component';
import { routes } from '../../app.routes';
import { environment } from '../../../environments/environment';

const API = environment.apiBase;

/** V3_055 — the Admin console opens an e-mail verification link, signed in or not. */
describe('VerifyEmailComponent', () => {
  let http: HttpTestingController;
  const setup = (token: string | null) => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(token ? { token } : {}) } } }],
    });
    http = TestBed.inject(HttpTestingController);
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(VerifyEmailComponent);
    f.detectChanges();
    return { f, nav };
  };
  const el = (f: { nativeElement: HTMLElement }, id: string) => (f.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const settle = async (f: { detectChanges: () => void; whenStable: () => Promise<unknown> }) => { await f.whenStable(); f.detectChanges(); };
  afterEach(() => http?.verify());

  it('is routed outside the sign-in guard', () => {
    const r = routes.find((x) => x.path === 'verify-email');
    expect(r).toBeTruthy();
    expect(r?.canActivate).toBeUndefined();
  });

  it('confirms the token, takes it out of the address bar, and says verified', async () => {
    const { f, nav } = setup('tok_123');
    expect(nav).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: {}, replaceUrl: true }));
    const req = http.expectOne((r) => r.method === 'POST' && r.url === `${API}/email-verification/confirm`);
    expect(req.request.body).toEqual({ token: 'tok_123' });
    req.flush({ success: true, data: { verified: true, app: 'ADMIN' }, meta: null, errors: [] });
    await settle(f);
    expect(el(f, 'verify-ok')).toBeTruthy();
    expect((f.nativeElement as HTMLElement).textContent).toContain('Zurapo Admin account');
  });

  it('an expired link explains itself', async () => {
    const { f } = setup('old');
    http.expectOne(`${API}/email-verification/confirm`).flush(
      { success: false, data: null, meta: null, errors: [{ code: 'EMAIL_LINK_EXPIRED', message: 'This link has expired. Send a new one from your profile.' }] },
      { status: 410, statusText: 'Gone' });
    await settle(f);
    expect(el(f, 'verify-failed')).toBeTruthy();
    expect((f.nativeElement as HTMLElement).textContent).toContain('expired');
  });

  it('no token: nothing is sent', async () => {
    const { f } = setup(null);
    await settle(f);
    expect(el(f, 'verify-failed')).toBeTruthy();
  });
});
