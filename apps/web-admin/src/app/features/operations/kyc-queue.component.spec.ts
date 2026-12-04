import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { KycQueueComponent } from './kyc-queue.component';
import { environment } from '../../../environments/environment';

const url = (p: string) => environment.apiBase + p;
const USERS = url('/users');

const user = (over: Record<string, unknown> = {}) => ({
  id: 'u-1', phone: '9822000001', role: 'TENANT', status: 'ACTIVE', kycStatus: 'SUBMITTED',
  profile: { fullName: 'Riya Shah' }, ...over,
});
const OWNER = user({ id: 'o-1', phone: '7400000101', role: 'PG_OWNER', profile: { fullName: 'Kiran Patel' } });
const RESIDENT = user();

/** 2026-12-04 — owners must be KYC-approved before submitting listings; they review here. */
describe('KycQueueComponent', () => {
  let http: HttpTestingController;

  const setup = (rows: unknown[] = [OWNER, RESIDENT]) => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(KycQueueComponent);
    f.detectChanges();
    flushQueue(f, rows);
    return f;
  };
  const flushQueue = (f: { detectChanges(): void }, rows: unknown[]) => {
    const req = http.expectOne((r) => r.url === USERS);
    // Filtered by the SERVER, so an owner who signed up long ago is not lost past page 1.
    expect(req.request.params.get('kycStatus')).toBe('SUBMITTED,UNDER_REVIEW');
    expect(req.request.params.get('role')).toBeNull();
    req.flush({ success: true, data: rows, meta: { page: 1, limit: 100, total: rows.length }, errors: [] });
    f.detectChanges();
  };
  const el = (f: { nativeElement: HTMLElement }, id: string) =>
    (f.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const text = (f: { nativeElement: HTMLElement }) => (f.nativeElement as HTMLElement).textContent ?? '';
  const openRow = (f: ReturnType<typeof setup>, id: string, docs: unknown[] = []) => {
    el(f, `kyc-row-${id}`)!.click();
    f.detectChanges();
    http.expectOne(url(`/kyc/${id}/documents`)).flush({ success: true, data: docs, meta: null, errors: [] });
    f.detectChanges();
  };

  afterEach(() => http.verify());

  it('lists owners and residents awaiting review, labelled, with an Owners filter', () => {
    const f = setup();
    expect(el(f, 'kyc-row-o-1')!.textContent).toContain('Owner');
    expect(el(f, 'kyc-row-u-1')!.textContent).toContain('Resident');
    el(f, 'kyc-filter-OWNERS')!.click();
    f.detectChanges();
    expect(el(f, 'kyc-row-o-1')).not.toBeNull();
    expect(el(f, 'kyc-row-u-1')).toBeNull();
  });

  it('shows an owner’s documents and opens one through the id-scoped signed link', () => {
    const f = setup();
    openRow(f, 'o-1', [{ id: 'd-1', docType: 'PAN', submissionNo: 1, status: 'SUBMITTED', mediaType: 'image', createdAt: '2026-12-04T00:00:00.000Z' }]);
    expect(el(f, 'kyc-owner-note')!.textContent).toContain('submit their listings');
    expect(el(f, 'kyc-doc-d-1')!.textContent).toContain('PAN card');
    (el(f, 'kyc-doc-d-1')!.querySelector('button') as HTMLButtonElement).click();
    http.expectOne(url('/kyc/o-1/documents/d-1/url')).flush({ success: true, data: { url: 'https://signed.example/pan.jpg', expiresIn: 60 }, meta: null, errors: [] });
    f.detectChanges();
    expect(el(f, 'kyc-doc-d-1')!.querySelector('img')!.getAttribute('src')).toBe('https://signed.example/pan.jpg');
  });

  it('approving an owner posts the decision, confirms they can submit listings, and reloads the queue', () => {
    const f = setup();
    openRow(f, 'o-1');
    el(f, 'kyc-approve')!.click();
    const req = http.expectOne(url('/kyc/o-1/review'));
    expect(req.request.body).toEqual({ decision: 'APPROVED', reason: undefined });
    req.flush({ success: true, data: { status: 'APPROVED' }, meta: null, errors: [] });
    f.detectChanges();
    flushQueue(f, [RESIDENT]);
    expect(el(f, 'kyc-msg')!.textContent).toContain('Kiran Patel is verified and can now submit listings.');
    expect(el(f, 'kyc-row-o-1')).toBeNull();
  });

  it('rejecting needs a typed reason, which is what the user sees', () => {
    const f = setup();
    openRow(f, 'o-1');
    el(f, 'kyc-reject')!.click();
    f.detectChanges();
    const confirm = el(f, 'kyc-confirm-reject') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    const box = el(f, 'kyc-reject-reason') as HTMLTextAreaElement;
    box.value = 'PAN photo is blurred.';
    box.dispatchEvent(new Event('input'));
    f.detectChanges();
    expect(confirm.disabled).toBe(false);
    confirm.click();
    const req = http.expectOne(url('/kyc/o-1/review'));
    expect(req.request.body).toEqual({ decision: 'REJECTED', reason: 'PAN photo is blurred.' });
    req.flush({ success: true, data: { status: 'REJECTED' }, meta: null, errors: [] });
    f.detectChanges();
    flushQueue(f, [RESIDENT]);
  });

  it('a refused decision stays in the drawer with the server’s message', () => {
    const f = setup();
    openRow(f, 'o-1');
    el(f, 'kyc-approve')!.click();
    http.expectOne(url('/kyc/o-1/review')).flush(
      { success: false, data: null, meta: null, errors: [{ code: 'Bad Request', message: 'KYC_NOT_REVIEWABLE' }] },
      { status: 400, statusText: 'Bad Request' });
    f.detectChanges();
    expect(el(f, 'kyc-review-error')).not.toBeNull();
    expect(text(f)).not.toContain('can now submit listings');
  });

  it('a failed load says so and can be retried', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(KycQueueComponent);
    f.detectChanges();
    http.expectOne((r) => r.url === USERS).flush({}, { status: 500, statusText: 'Server Error' });
    f.detectChanges();
    expect(el(f, 'kyc-load-error')).not.toBeNull();
    (el(f, 'kyc-load-error')!.querySelector('button') as HTMLButtonElement).click();
    flushQueue(f, []);
    expect(text(f)).toContain('Queue is clear');
  });
});
