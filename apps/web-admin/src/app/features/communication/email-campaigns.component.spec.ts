import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { EmailCampaignsComponent, apiErrorCode, cleanInput } from './email-campaigns.component';
import { NAV_CONFIG } from '../../core/navigation/nav.config';
import { routes } from '../../app.routes';
import { environment } from '../../../environments/environment';

const BASE = environment.apiBase + '/admin/campaigns';
const counts = (over: Record<string, number> = {}) => ({ recipients: 0, queued: 0, sent: 0, skipped: 0, failed: 0, opened: 0, unsubscribed: 0, ...over });
const camp = (over: Record<string, unknown> = {}) => ({
  id: 'c-1', audience: 'RESIDENT', subject: 'New PGs this week', preheader: null, heading: 'Fresh stays', body: 'We added new PGs near you.',
  ctaLabel: null, ctaUrl: null, imageUrl: null, imageAlt: null, status: 'DRAFT', createdAt: '2026-12-05T10:00:00.000Z', updatedAt: '2026-12-05T10:00:00.000Z',
  sendStartedAt: null, sendFinishedAt: null, counts: counts(), ...over,
});
const ok = (data: unknown) => ({ success: true, data, meta: null, errors: [] });

/**
 * V3_054 — the Email campaigns page: list with counts, the editor's live audience
 * count, draft save, preview, test, and the send confirmation including the
 * AUDIENCE_CHANGED retry.
 */
describe('EmailCampaignsComponent', () => {
  let http: HttpTestingController;
  const setup = (list = [camp()], configured = true) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(EmailCampaignsComponent);
    f.detectChanges();
    http.expectOne(BASE).flush(ok({ items: list, configured }));
    return f;
  };
  const el = (f: { nativeElement: HTMLElement }, id: string) => (f.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const settle = async (f: { detectChanges: () => void; whenStable: () => Promise<unknown> }) => { await f.whenStable(); f.detectChanges(); };
  const type = (f: { nativeElement: HTMLElement }, id: string, v: string) => {
    const i = el(f, id) as HTMLInputElement; i.value = v; i.dispatchEvent(new Event('input'));
  };
  afterEach(() => http?.verify());

  it('is in the nav and routed behind MARKETING_CAMPAIGNS', () => {
    const nav = NAV_CONFIG.find((n) => n.id === 'email-campaigns');
    expect(nav?.route).toBe('/communication/campaigns');
    expect(nav?.capabilities).toEqual(['MARKETING_CAMPAIGNS']);
    const shell = routes.find((r) => r.children?.some((c) => c.path === 'communication/campaigns'));
    expect(shell?.children?.find((c) => c.path === 'communication/campaigns')?.data?.['capabilities']).toEqual(['MARKETING_CAMPAIGNS']);
  });

  it('lists campaigns with counts; drafts show dashes', async () => {
    const f = setup([camp(), camp({ id: 'c-2', subject: 'Owner tips', audience: 'OWNER', status: 'SENT', counts: counts({ recipients: 40, sent: 38, opened: 12, unsubscribed: 1 }) })]);
    await settle(f);
    expect(el(f, 'campaign-c-1')!.textContent).toContain('Draft');
    expect(el(f, 'campaign-c-1')!.textContent).toContain('—');
    const sent = el(f, 'campaign-c-2')!.textContent!;
    expect(sent).toContain('Owners');
    expect(sent).toContain('38 / 40');
    expect(sent).toContain('12');
  });

  it('says so when marketing is not switched on', async () => {
    const f = setup([], false);
    await settle(f);
    expect(el(f, 'not-configured')).toBeTruthy();
    expect(el(f, 'campaigns-empty')).toBeTruthy();
  });

  it('a new draft: live audience count, validation, then create', async () => {
    const f = setup([]);
    await settle(f);
    el(f, 'new-campaign')!.click();
    f.detectChanges();
    http.expectOne((r) => r.url === `${BASE}/audience-count` && r.params.get('audience') === 'RESIDENT').flush(ok({ audience: 'RESIDENT', count: 7 }));
    await settle(f);
    expect(el(f, 'audience-count')!.textContent).toContain('7');

    el(f, 'audience-OWNER')!.click();
    f.detectChanges();
    http.expectOne((r) => r.url === `${BASE}/audience-count` && r.params.get('audience') === 'OWNER').flush(ok({ audience: 'OWNER', count: 2 }));
    await settle(f);
    expect(el(f, 'audience-count')!.textContent).toContain('2');

    type(f, 'f-subject', 'Tips for owners');
    type(f, 'f-heading', 'Fill beds faster');
    type(f, 'f-body', 'Three things that help.\n\nAdd photos.');
    type(f, 'f-cta-label', 'Open app');
    type(f, 'f-cta-url', 'http://owner.zurapo.com');
    await settle(f);
    el(f, 'save')!.click();
    await settle(f);
    expect(el(f, 'form-error')!.textContent).toContain('https://');

    type(f, 'f-cta-url', 'https://owner.zurapo.com/');
    await settle(f);
    el(f, 'save')!.click();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === BASE);
    expect(req.request.body).toEqual({
      audience: 'OWNER', subject: 'Tips for owners', heading: 'Fill beds faster', body: 'Three things that help.\n\nAdd photos.',
      preheader: undefined, ctaLabel: 'Open app', ctaUrl: 'https://owner.zurapo.com/',
    });
    req.flush(ok(camp({ audience: 'OWNER', subject: 'Tips for owners', heading: 'Fill beds faster', body: 'Three things that help.\n\nAdd photos.', ctaLabel: 'Open app', ctaUrl: 'https://owner.zurapo.com/' })));
    await settle(f);
    expect(el(f, 'notice')!.textContent).toContain('Draft saved');
    expect((el(f, 'send-btn') as HTMLButtonElement).disabled).toBe(false);
  });

  it('preview, test, and send with the confirmed count — retrying when the audience moved', async () => {
    const f = setup();
    await settle(f);
    el(f, 'campaign-c-1')!.click();
    f.detectChanges();
    http.expectOne((r) => r.url === `${BASE}/audience-count`).flush(ok({ audience: 'RESIDENT', count: 5 }));
    await settle(f);

    el(f, 'preview-btn')!.click();
    http.expectOne(`${BASE}/c-1/preview`).flush(ok({ subject: 's', html: '<html><body>Hi Asha,</body></html>', text: '' }));
    await settle(f);
    const frame = (f.nativeElement as HTMLElement).querySelector('iframe')!;
    expect(frame.getAttribute('sandbox')).toBe('allow-same-origin'); // never allow-scripts

    el(f, 'test-btn')!.click();
    http.expectOne((r) => r.method === 'POST' && r.url === `${BASE}/c-1/test`).flush(ok({ sent: true }));
    await settle(f);
    expect(el(f, 'notice')!.textContent).toContain('Test sent');

    el(f, 'send-btn')!.click();
    http.expectOne((r) => r.url === `${BASE}/audience-count`).flush(ok({ audience: 'RESIDENT', count: 5 }));
    await settle(f);
    expect(el(f, 'confirm-count')!.textContent).toContain('5');

    el(f, 'confirm-send-btn')!.click();
    const stale = http.expectOne((r) => r.method === 'POST' && r.url === `${BASE}/c-1/send`);
    expect(stale.request.body).toEqual({ expectedCount: 5 });
    stale.flush({ success: false, data: null, meta: null, errors: [{ code: 'AUDIENCE_CHANGED', message: 'changed', details: { audienceCount: 6 } }] }, { status: 409, statusText: 'Conflict' });
    await settle(f);
    expect(el(f, 'action-error')!.textContent).toContain('changed to 6');
    expect(el(f, 'confirm-count')!.textContent).toContain('6');

    el(f, 'confirm-send-btn')!.click();
    const go = http.expectOne((r) => r.method === 'POST' && r.url === `${BASE}/c-1/send`);
    expect(go.request.body).toEqual({ expectedCount: 6 });
    go.flush(ok(camp({ status: 'SENT', counts: counts({ recipients: 6, sent: 6 }) })));
    await settle(f);
    expect(el(f, 'status')!.textContent).toContain('Sent');
    expect(el(f, 'n-sent')!.textContent).toContain('6');
  });

  it('header image: needs a description, uploads straight to storage, attaches, and can be removed', async () => {
    const f = setup();
    await settle(f);
    el(f, 'campaign-c-1')!.click();
    f.detectChanges();
    http.expectOne((r) => r.url === `${BASE}/audience-count`).flush(ok({ audience: 'RESIDENT', count: 5 }));
    await settle(f);
    const fileInput = el(f, 'f-image-file') as HTMLInputElement;
    expect(fileInput.disabled).toBe(true); // description first
    type(f, 'f-image-alt', 'A bright twin room');
    await settle(f);
    expect((el(f, 'f-image-file') as HTMLInputElement).disabled).toBe(false);

    const blob = new Blob([new Uint8Array(2048)], { type: 'image/jpeg' });
    f.componentInstance.prepare = async () => blob;
    const picked = new File([new Uint8Array(10)], 'room.png', { type: 'image/png' });
    const input = el(f, 'f-image-file') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [picked], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle(f);
    const presign = http.expectOne((r) => r.method === 'POST' && r.url === `${BASE}/c-1/image/upload-url`);
    expect(presign.request.body).toEqual({ contentType: 'image/jpeg', sizeBytes: 2048 });
    presign.flush(ok({ key: 'email/campaign/c-1/k.jpg', uploadUrl: 'http://storage.test/email/campaign/c-1/k.jpg?sig', expiresIn: 300 }));
    await settle(f);
    const put = http.expectOne('http://storage.test/email/campaign/c-1/k.jpg?sig');
    expect(put.request.method).toBe('PUT');
    expect(put.request.headers.get('Content-Type')).toBe('image/jpeg');
    expect(put.request.headers.has('Authorization')).toBe(false);
    put.flush(null);
    await settle(f);
    const attach = http.expectOne((r) => r.method === 'PUT' && r.url === `${BASE}/c-1/image`);
    expect(attach.request.body).toEqual({ key: 'email/campaign/c-1/k.jpg', alt: 'A bright twin room' });
    attach.flush(ok(camp({ imageUrl: 'http://media.test/email/campaign/c-1/k.jpg', imageAlt: 'A bright twin room' })));
    await settle(f);
    expect((el(f, 'image-thumb') as HTMLImageElement).alt).toBe('A bright twin room');

    el(f, 'image-remove')!.click();
    http.expectOne((r) => r.method === 'DELETE' && r.url === `${BASE}/c-1/image`).flush(ok(camp()));
    await settle(f);
    expect(el(f, 'image-thumb')).toBeNull();
  });

  it('a rejected image shows why and uploads nothing', async () => {
    const f = setup();
    await settle(f);
    el(f, 'campaign-c-1')!.click();
    f.detectChanges();
    http.expectOne((r) => r.url === `${BASE}/audience-count`).flush(ok({ audience: 'RESIDENT', count: 5 }));
    await settle(f);
    type(f, 'f-image-alt', 'A bright twin room');
    await settle(f);
    f.componentInstance.prepare = async () => { throw new Error('This GIF is larger than 1 MB. Use a smaller one, or a JPEG.'); };
    const input = el(f, 'f-image-file') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [new File([''], 'big.gif', { type: 'image/gif' })], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle(f);
    expect(el(f, 'image-error')!.textContent).toContain('larger than 1 MB');
  });

  it('a new campaign asks to save before adding an image', async () => {
    const f = setup([]);
    await settle(f);
    el(f, 'new-campaign')!.click();
    f.detectChanges();
    http.expectOne((r) => r.url === `${BASE}/audience-count`).flush(ok({ audience: 'RESIDENT', count: 0 }));
    await settle(f);
    expect(el(f, 'image-save-first')).toBeTruthy();
  });

  it('a test without a verified admin address points to Settings', async () => {
    const f = setup();
    await settle(f);
    el(f, 'campaign-c-1')!.click();
    f.detectChanges();
    http.expectOne((r) => r.url === `${BASE}/audience-count`).flush(ok({ audience: 'RESIDENT', count: 5 }));
    await settle(f);
    el(f, 'test-btn')!.click();
    http.expectOne((r) => r.method === 'POST' && r.url === `${BASE}/c-1/test`).flush(
      { success: false, data: null, meta: null, errors: [{ code: 'ADMIN_EMAIL_NOT_VERIFIED', message: 'Your own e-mail address must be verified to receive a test.' }] },
      { status: 400, statusText: 'Bad Request' });
    await settle(f);
    const hint = el(f, 'needs-email')!;
    expect(hint.textContent).toContain('verified email address');
    expect(hint.querySelector('a')!.getAttribute('href')).toBe('/admin/settings');
    expect(el(f, 'action-error')).toBeNull();
  });

  it('a sent campaign is read-only', async () => {
    const f = setup([camp({ status: 'SENT', counts: counts({ recipients: 3, sent: 3, opened: 1 }) })]);
    await settle(f);
    el(f, 'campaign-c-1')!.click();
    await settle(f);
    expect(el(f, 'save')).toBeNull();
    expect(el(f, 'send-btn')).toBeNull();
    expect(el(f, 'n-opened')!.textContent).toContain('1');
  });

  it('helpers: empty optional fields are dropped; the error code and details are read', () => {
    expect(cleanInput({ audience: 'RESIDENT', subject: ' a ', heading: 'b', body: 'c', preheader: '', ctaLabel: ' ', ctaUrl: null }))
      .toEqual({ audience: 'RESIDENT', subject: 'a', heading: 'b', body: 'c', preheader: undefined, ctaLabel: undefined, ctaUrl: undefined });
    expect(apiErrorCode({ error: { errors: [{ code: 'X', details: { n: 1 } }] } })).toEqual({ code: 'X', details: { n: 1 } });
    expect(apiErrorCode(null)).toEqual({ code: undefined, details: undefined });
  });
});
