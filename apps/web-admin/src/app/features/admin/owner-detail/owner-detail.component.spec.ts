import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { OwnerDetailComponent } from './owner-detail.component';
import { SessionStore } from '../../../core/auth/session.store';
import { Capability } from '../../../core/models/capability.model';
import { environment } from '../../../../environments/environment';

const url = (p: string) => environment.apiBase + p;
const ok = (data: unknown, meta: unknown = null) => ({ success: true, data, meta, errors: [] });
const OPS: Capability[] = ['OWNER_MANAGEMENT', 'KYC_OPERATIONS', 'PROPERTY_ADMINISTRATION_VIEW', 'USER_OPERATIONS'];
const SUPER: Capability[] = [...OPS, 'OWNER_ADMINISTRATION'];

const details = (over: Record<string, unknown> = {}) => ({
  owner: {
    id: 'o-1', phone: '9811000001', email: null, status: 'ACTIVE', phoneVerifiedAt: '2026-12-01T00:00:00.000Z',
    lastLoginAt: null, createdAt: '2026-12-01T00:00:00.000Z', name: 'Asha Patel', kycStatus: 'NOT_STARTED',
    onboarding: { phoneVerified: true, hasPassword: false, loginable: true },
    properties: { total: 1, draft: 1, pendingReview: 0, active: 0 },
    roles: [{ role: 'PG_OWNER', status: 'ACTIVE', source: 'SIGNUP', createdAt: '2026-12-01T00:00:00.000Z' }],
  },
  profile: {
    fullName: 'Asha Patel', dateOfBirth: null, gender: null, addressLine1: null, city: 'Pune', state: null,
    pincode: null, occupation: null, emergencyContactName: null, emergencyContactPhone: null,
  },
  kyc: { status: 'NOT_STARTED', submittedAt: null, reviewedAt: null, rejectionReason: null, documents: 0, needsStaffConfirmation: false },
  stats: { beds: { total: 4, occupied: 1, available: 3 }, currentResidents: 1, bookings: { upcoming: 0, checkedIn: 1 } },
  checklist: [
    { key: 'PHONE_VERIFIED', done: true }, { key: 'PROFILE_NAME', done: true }, { key: 'KYC_DOCUMENTS', done: false },
    { key: 'KYC_APPROVED', done: false }, { key: 'FIRST_PROPERTY', done: true }, { key: 'LISTING_LIVE', done: false },
  ],
  ...over,
});

const property = (over: Record<string, unknown> = {}) => ({
  id: 'p-1', name: 'Maple Nivas', propertyType: 'COLIVING', status: 'DRAFT', city: 'Pune', areaLocality: 'Baner',
  addressLine1: '1 Rd', state: 'MH', pincode: '411045', createdAt: '2026-12-02T00:00:00.000Z', updatedAt: '2026-12-02T00:00:00.000Z',
  verifiedAt: null, rejectionReason: null, owner: { id: 'o-1', phone: '9811000001', status: 'ACTIVE' },
  stats: { totalBeds: 4, occupiedBeds: 1, reservedBeds: 0, availableBeds: 3, maintenanceBeds: 0, occupancyRate: 25 },
  minPricePaisa: 800000, maxPricePaisa: 900000, coverImageUrl: null, photoCount: 2,
  readiness: { hasBeds: true, hasPhotos: true, hasLocation: true, hasDailyPrices: true, ready: true }, ...over,
});

/** The Admin owner page — everything about one owner, and their work done for them. */
describe('OwnerDetailComponent', () => {
  let http: HttpTestingController;

  const setup = (caps: Capability[] = OPS, tab: string | null = null) => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: {
          paramMap: convertToParamMap({ id: 'o-1' }), queryParamMap: convertToParamMap(tab ? { tab } : {}) } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    TestBed.inject(SessionStore).setUser({ id: 'me-1', name: 'Ops', email: 'o@zurapo.test', role: 'SUPER_ADMIN',
      backendRole: 'OPS_ADMIN', initials: 'O', organization: 'Zurapo', capabilities: caps });
    const f = TestBed.createComponent(OwnerDetailComponent);
    f.detectChanges();
    return f;
  };
  const el = (f: { nativeElement: HTMLElement }, id: string) => f.nativeElement.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const flushDetails = (f: ReturnType<typeof setup>, d = details()) => {
    http.expectOne(url('/admin/owners/o-1/details')).flush(ok(d));
    f.detectChanges();
  };
  const settle = async (f: ReturnType<typeof setup>) => { await f.whenStable(); f.detectChanges(); };
  const tab = (f: ReturnType<typeof setup>, id: string) => { el(f, 'tab-' + id)!.click(); f.detectChanges(); };

  afterEach(() => { http.verify(); vi.restoreAllMocks(); localStorage.clear(); });

  it('loads the owner record in one call and shows the go-live checklist with the next step highlighted', () => {
    const f = setup();
    expect(el(f, 'owner-loading')).toBeTruthy();
    flushDetails(f);
    expect(el(f, 'owner-name')?.textContent).toContain('Asha Patel');
    expect(el(f, 'checklist-progress')?.textContent).toContain('3 of 6 done');
    expect(el(f, 'step-KYC_DOCUMENTS')?.getAttribute('data-done')).toBe('false');
    expect(el(f, 'step-action-KYC_DOCUMENTS')?.className).toContain('bg-accent');   // the next thing to do
    expect(el(f, 'step-action-PHONE_VERIFIED')).toBeNull();                         // only the owner can do it
    expect(el(f, 'stat-beds')?.textContent).toContain('4');
  });

  it('OPS manages the owner but gets no account suspension (that stays SUPER)', () => {
    const f = setup(OPS);
    flushDetails(f);
    expect(el(f, 'owner-suspend')).toBeNull();
    expect(el(f, 'header-create-property')?.getAttribute('href')).toContain('ownerId=o-1');
  });

  it('SUPER can suspend from the owner page', () => {
    const f = setup(SUPER);
    flushDetails(f);
    el(f, 'owner-suspend')!.click();
    const req = http.expectOne(url('/admin/owners/o-1/status'));
    expect(req.request.body).toEqual({ status: 'SUSPENDED' });
    req.flush(ok({}));
    flushDetails(f, details({ owner: { ...details().owner, status: 'SUSPENDED' } }));
    expect(el(f, 'owner-activate')).toBeTruthy();
  });

  /*
   * V3_051 — one person, many roles: an owner who also stays with Zurapo on the
   * same number. Suspension is of the OWNER role only.
   */
  describe('an owner who is also a resident', () => {
    const both = () => details({ owner: { ...details().owner, roles: [
      { role: 'TENANT', status: 'ACTIVE', source: 'SIGNUP', createdAt: '2026-11-01T00:00:00.000Z' },
      { role: 'PG_OWNER', status: 'ACTIVE', source: 'SELF_ENROLL', createdAt: '2026-12-04T00:00:00.000Z' },
    ] } });

    it('says so in the header', () => {
      const f = setup();
      flushDetails(f, both());
      expect(el(f, 'owner-also')?.textContent).toContain('Also a resident');
    });

    it('a plain owner shows no such chip', () => {
      const f = setup();
      flushDetails(f);
      expect(el(f, 'owner-also')).toBeNull();
    });

    it('suspending says their stays are not affected', () => {
      const f = setup(SUPER);
      flushDetails(f, both());
      el(f, 'owner-suspend')!.click();
      http.expectOne(url('/admin/owners/o-1/status')).flush(ok({}));
      f.detectChanges();
      expect(el(f, 'owner-toast')?.textContent).toContain('stays as a resident are not affected');
      flushDetails(f, both());
    });
  });

  it('shows a distinct error with retry when the owner cannot be loaded', () => {
    const f = setup();
    http.expectOne(url('/admin/owners/o-1/details')).flush(
      { success: false, data: null, meta: null, errors: [{ code: 'Forbidden', message: 'INSUFFICIENT_ROLE' }] },
      { status: 403, statusText: 'Forbidden' });
    f.detectChanges();
    expect(el(f, 'owner-error')?.textContent).toContain('Your role can’t do this');
  });

  describe('Profile', () => {
    it('sends only the changed fields, never the phone', async () => {
      const f = setup(OPS, 'profile');
      flushDetails(f);
      await settle(f);
      expect(el(f, 'pf-phone')?.textContent).toContain('9811000001');
      expect(el(f, 'pf-phone')?.tagName).not.toBe('INPUT');
      const city = el(f, 'pf-city') as HTMLInputElement;
      city.value = 'Mumbai'; city.dispatchEvent(new Event('input'));
      const email = el(f, 'pf-email') as HTMLInputElement;
      email.value = 'Asha@Example.com'; email.dispatchEvent(new Event('input'));
      await settle(f);
      el(f, 'pf-save')!.click();
      const req = http.expectOne(url('/admin/owners/o-1/profile'));
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ city: 'Mumbai', email: 'asha@example.com' });
      req.flush(ok(details({ profile: { ...details().profile, city: 'Mumbai' } })));
      f.detectChanges();
      expect(el(f, 'owner-toast')?.textContent).toContain('Profile saved');
    });

    it('catches a bad pincode before calling the API, and shows the server’s 409', async () => {
      const f = setup(OPS, 'profile');
      flushDetails(f);
      await settle(f);
      const pin = el(f, 'pf-pincode') as HTMLInputElement;
      pin.value = '12'; pin.dispatchEvent(new Event('input'));
      await settle(f);
      el(f, 'pf-save')!.click(); f.detectChanges();
      expect(el(f, 'pf-error')?.textContent).toContain('6 digits');
      pin.value = ''; pin.dispatchEvent(new Event('input'));
      const email = el(f, 'pf-email') as HTMLInputElement;
      email.value = 'taken@example.com'; email.dispatchEvent(new Event('input'));
      await settle(f);
      el(f, 'pf-save')!.click();
      http.expectOne(url('/admin/owners/o-1/profile')).flush(
        { success: false, data: null, meta: null, errors: [{ code: 'Conflict', message: 'EMAIL_ALREADY_REGISTERED' }] },
        { status: 409, statusText: 'Conflict' });
      f.detectChanges();
      expect(el(f, 'pf-error')?.textContent).toContain('Another account already uses this email');
    });
  });

  describe('KYC', () => {
    it('uploads for the owner: presign (kyc, owner) → PUT → register for the owner, then refreshes', async () => {
      const f = setup(OPS, 'kyc');
      flushDetails(f);
      http.expectOne(url('/kyc/o-1/documents')).flush(ok([]));
      f.detectChanges();
      expect(el(f, 'kyc-docs-empty')).toBeTruthy();

      const file = new File([new Uint8Array(20)], 'pan.jpg', { type: 'image/jpeg' });
      const input = el(f, 'kyc-file-PAN') as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [file] });
      input.dispatchEvent(new Event('change'));

      const pre = http.expectOne(url('/uploads/presign'));
      expect(pre.request.body).toMatchObject({ scope: 'kyc', entityId: 'o-1', contentType: 'image/jpeg' });
      pre.flush(ok({ key: 'kyc/o-1/x.jpg', uploadUrl: 'https://storage.example/put', expiresIn: 300, scope: 'kyc' }));
      http.expectOne('https://storage.example/put').flush(null);
      const reg = http.expectOne(url('/admin/owners/o-1/kyc/documents'));
      expect(reg.request.body).toEqual({ docType: 'PAN', key: 'kyc/o-1/x.jpg' });
      reg.flush(ok({ id: 'd-1', docType: 'PAN', status: 'SUBMITTED' }));
      flushDetails(f, details({ kyc: { ...details().kyc, status: 'SUBMITTED', documents: 1 } }));
      http.expectOne(url('/kyc/o-1/documents')).flush(ok([
        { id: 'd-1', docType: 'PAN', submissionNo: 1, status: 'SUBMITTED', mediaType: 'image', createdAt: '2026-12-04T00:00:00.000Z' }]));
      f.detectChanges();
      expect(el(f, 'kyc-docs')).toBeTruthy();
      expect(el(f, 'kyc-badge')?.textContent).toContain('KYC to review');
    });

    it('refuses a file type the server will not take, without calling it', () => {
      const f = setup(OPS, 'kyc');
      flushDetails(f);
      http.expectOne(url('/kyc/o-1/documents')).flush(ok([]));
      f.detectChanges();
      const input = el(f, 'kyc-file-PAN') as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.gif', { type: 'image/gif' })] });
      input.dispatchEvent(new Event('change'));
      f.detectChanges();
      http.expectNone(url('/uploads/presign'));
      expect(el(f, 'kyc-upload-error')?.textContent).toContain('JPG, PNG or PDF');
    });

    it('approves through the normal review once documents exist; a reject needs a reason', async () => {
      const submitted = details({ kyc: { status: 'SUBMITTED', submittedAt: '2026-12-04T00:00:00.000Z', reviewedAt: null, rejectionReason: null, documents: 1, needsStaffConfirmation: false } });
      const f = setup(OPS, 'kyc');
      flushDetails(f, submitted);
      http.expectOne(url('/kyc/o-1/documents')).flush(ok([
        { id: 'd-1', docType: 'PAN', submissionNo: 1, status: 'SUBMITTED', mediaType: 'image', createdAt: '2026-12-04T00:00:00.000Z' }]));
      f.detectChanges();
      el(f, 'kyc-reject')!.click(); f.detectChanges(); await settle(f);
      expect((el(f, 'kyc-reject-confirm') as HTMLButtonElement).disabled).toBe(true);   // no reason yet
      el(f, 'kyc-reject-cancel')!.click(); f.detectChanges();
      el(f, 'kyc-approve')!.click();
      const req = http.expectOne(url('/kyc/o-1/review'));
      expect(req.request.body).toEqual({ decision: 'APPROVED', reason: undefined });
      req.flush(ok({}));
      flushDetails(f, details({ kyc: { ...submitted.kyc, status: 'APPROVED' } }));
      http.expectOne(url('/kyc/o-1/documents')).flush(ok([]));
      f.detectChanges();
      expect(el(f, 'kyc-review')).toBeNull();
      expect(el(f, 'kyc-upload-locked')).toBeTruthy();
    });
  });

  /* V3_051 — KYC approved by the PG the person stays at: staff must confirm it before listings can go for review. */
  describe('KYC approved by their PG', () => {
    const pgApproved = () => details({ kyc: {
      status: 'APPROVED', submittedAt: '2026-11-20T00:00:00.000Z', reviewedAt: '2026-11-21T00:00:00.000Z',
      rejectionReason: null, documents: 2, needsStaffConfirmation: true } });
    const docs = [{ id: 'd-1', docType: 'AADHAAR_FRONT', submissionNo: 1, status: 'APPROVED', mediaType: 'image', createdAt: '2026-11-20T00:00:00.000Z' }];

    it('is shown as "KYC to confirm", and confirming goes through the normal review as APPROVED', () => {
      const f = setup(OPS, 'kyc');
      flushDetails(f, pgApproved());
      http.expectOne(url('/kyc/o-1/documents')).flush(ok(docs));
      f.detectChanges();
      expect(el(f, 'owner-kyc')?.textContent).toContain('KYC to confirm');
      expect(el(f, 'kyc-badge')?.textContent).toContain('KYC to confirm');
      expect(el(f, 'kyc-review')).toBeNull();   // not a fresh submission
      el(f, 'kyc-confirm-staff')!.click();
      const req = http.expectOne(url('/kyc/o-1/review'));
      expect(req.request.body).toEqual({ decision: 'APPROVED', reason: undefined });
      req.flush(ok({}));
      flushDetails(f, details({ kyc: { ...pgApproved().kyc, needsStaffConfirmation: false } }));
      http.expectOne(url('/kyc/o-1/documents')).flush(ok(docs));
      f.detectChanges();
      expect(el(f, 'kyc-confirm')).toBeNull();
      expect(el(f, 'kyc-badge')?.textContent).toContain('KYC approved');
    });

    it('a staff member without KYC operations is told a reviewer must confirm it', () => {
      const f = setup(['OWNER_MANAGEMENT'], 'kyc');
      flushDetails(f, pgApproved());
      http.expectOne(url('/kyc/o-1/documents')).flush(ok(docs));
      f.detectChanges();
      expect(el(f, 'kyc-confirm-staff')).toBeNull();
      expect(el(f, 'kyc-confirm-no-access')).toBeTruthy();
    });

    it('the Properties tab explains that listings wait for Zurapo’s confirmation', () => {
      const f = setup(OPS, 'properties');
      flushDetails(f, pgApproved());
      http.expectOne((r) => r.url === url('/admin/properties')).flush(ok([property()], { page: 1, limit: 100, total: 1 }));
      f.detectChanges();
      expect(el(f, 'props-kyc-note')?.textContent).toContain('Confirm it on the KYC tab');
    });
  });

  describe('Properties', () => {
    it('submits a draft for review on the owner’s behalf and says it is in the review queue', () => {
      const f = setup(OPS, 'properties');
      flushDetails(f, details({ kyc: { ...details().kyc, status: 'APPROVED' } }));
      const list = http.expectOne((r) => r.url === url('/admin/properties'));
      expect(list.request.params.get('ownerId')).toBe('o-1');
      list.flush(ok([property()], { page: 1, limit: 100, total: 1 }));
      f.detectChanges();
      expect(el(f, 'props-kyc-note')).toBeNull();
      el(f, 'prop-submit-p-1')!.click();
      http.expectOne(url('/properties/p-1/submit')).flush(ok({ id: 'p-1', status: 'PENDING_REVIEW' }));
      f.detectChanges();
      expect(el(f, 'props-toast')?.textContent).toContain('review queue');
      flushDetails(f);
      http.expectOne((r) => r.url === url('/admin/properties')).flush(ok([property({ status: 'PENDING_REVIEW' })], { page: 1, limit: 100, total: 1 }));
      f.detectChanges();
      expect(el(f, 'prop-submit-p-1')).toBeNull();
    });

    it('shows the server’s gate (owner KYC) on the property instead of pretending', () => {
      const f = setup(OPS, 'properties');
      flushDetails(f);
      http.expectOne((r) => r.url === url('/admin/properties')).flush(ok([property()], { page: 1, limit: 100, total: 1 }));
      f.detectChanges();
      expect(el(f, 'props-kyc-note')).toBeTruthy();
      el(f, 'prop-submit-p-1')!.click();
      http.expectOne(url('/properties/p-1/submit')).flush(
        { success: false, data: null, meta: null, errors: [{ code: 'Bad Request', message: 'OWNER_NOT_VERIFIED' }] },
        { status: 400, statusText: 'Bad Request' });
      f.detectChanges();
      expect(el(f, 'prop-submit-error-p-1')?.textContent).toContain('KYC must be approved');
    });

    it('lists the readiness the server enforces on a draft', () => {
      const f = setup(OPS, 'properties');
      flushDetails(f);
      http.expectOne((r) => r.url === url('/admin/properties')).flush(ok([
        property({ readiness: { hasBeds: true, hasPhotos: false, hasLocation: false, hasDailyPrices: true, ready: false } })],
        { page: 1, limit: 100, total: 1 }));
      f.detectChanges();
      const chips = el(f, 'prop-readiness-p-1')?.textContent ?? '';
      expect(chips).toContain('Photos');
      expect(chips).toContain('Map pin');
    });
  });

  it('Bookings tab asks the server for this owner only', () => {
    const f = setup(OPS);
    flushDetails(f);
    tab(f, 'bookings');
    const req = http.expectOne((r) => r.url === url('/bookings'));
    expect(req.request.params.get('ownerId')).toBe('o-1');
    req.flush(ok([{ id: 'b-1', bookingNumber: 'BK-1', tenantName: 'Ravi', propertyName: 'Maple Nivas', status: 'CHECKED_IN', checkInDate: '2026-12-01', rentPaisa: 900000 }],
      { page: 1, limit: 20, total: 1 }));
    f.detectChanges();
    expect(el(f, 'records-bookings')?.textContent).toContain('BK-1');
    expect(el(f, 'records-bookings')?.textContent).toContain('₹9,000');
  });

  it('Activity tab tells who did what', () => {
    const f = setup(OPS);
    flushDetails(f);
    tab(f, 'activity');
    http.expectOne(url('/admin/owners/o-1/activity')).flush(ok([
      { id: 'a1', action: 'PROFILE_UPDATED', entityType: 'user', entityId: 'o-1', details: { fields: ['email', 'city'] },
        actor: { id: 'ops-1', name: 'Ravi', role: 'OPS_ADMIN' }, createdAt: '2026-12-04T10:00:00.000Z' },
      { id: 'a2', action: 'KYC_DOCUMENT_UPLOADED', entityType: 'kyc_document', entityId: 'd-1', details: { docType: 'PAN' },
        actor: { id: 'ops-1', name: null, role: 'OPS_ADMIN' }, createdAt: '2026-12-04T09:00:00.000Z' },
    ]));
    f.detectChanges();
    const text = el(f, 'activity-list')?.textContent ?? '';
    expect(text).toContain('Updated the profile: email, city');
    expect(text).toContain('Uploaded PAN card');
    expect(text).toContain('Ravi · Operations Admin');
  });
});
