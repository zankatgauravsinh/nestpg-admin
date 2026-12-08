import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { GateStaffCardComponent } from './gate-staff-card.component';
import { SessionStore } from '../../core/auth/session.store';
import { CurrentUser } from '../../core/models/role.model';
import { Capability } from '../../core/models/capability.model';
import { environment } from '../../../environments/environment';

const URL = environment.apiBase + '/admin/properties/p-1/gate-staff';
const user = (capabilities: Capability[]): CurrentUser => ({
  id: 'u-1', name: 'Ops', email: 'o@zurapo.test', role: 'SUPER_ADMIN',
  backendRole: 'OPS_ADMIN', initials: 'O', organization: 'Zurapo', capabilities,
});
const RAVI = { userId: 's-1', name: 'Ravi', phone: '9000000001', role: 'SECURITY', status: 'ACTIVE', assignedAt: '2026-12-08T00:00:00.000Z' };
const ok = (data: unknown) => ({ success: true, data, meta: null, errors: [] });

describe('GateStaffCardComponent (A-G14)', () => {
  let http: HttpTestingController;
  afterEach(() => http.verify());

  const setup = (caps: Capability[] = ['COMMUNITY_OPERATIONS']) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(SessionStore).setUser(user(caps));
    const f = TestBed.createComponent(GateStaffCardComponent);
    f.componentRef.setInput('propertyId', 'p-1');
    f.detectChanges();
    return f;
  };
  const el = (f: { nativeElement: HTMLElement }, id: string) => f.nativeElement.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const txt = (n: HTMLElement | null) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const type = async (f: any, value: string) => {
    const box = el(f, 'gate-staff-phone') as HTMLInputElement;
    box.value = value; box.dispatchEvent(new Event('input')); await f.whenStable(); f.detectChanges();
  };

  it('is hidden, and asks nothing, without COMMUNITY_OPERATIONS', () => {
    const f = setup(['OPERATIONAL_READ']);
    expect(el(f, 'gate-staff')).toBeNull();
    http.expectNone(URL);
  });

  it('lists the staff with role and phone', () => {
    const f = setup();
    http.expectOne(URL).flush(ok([RAVI]));
    f.detectChanges();
    expect(txt(el(f, 'gate-staff-s-1'))).toContain('Ravi');
    expect(txt(el(f, 'gate-staff-s-1'))).toContain('Security · 9000000001');
  });

  it('empty and error are different states', () => {
    const f = setup();
    http.expectOne(URL).flush(ok([]));
    f.detectChanges();
    expect(el(f, 'gate-staff-empty')).toBeTruthy();
    const g = TestBed.createComponent(GateStaffCardComponent);
    g.componentRef.setInput('propertyId', 'p-1'); g.detectChanges();
    http.expectOne(URL).flush({}, { status: 500, statusText: 'x' }); g.detectChanges();
    expect(el(g, 'gate-staff-error')).toBeTruthy();
    expect(el(g, 'gate-staff-empty')).toBeNull();
  });

  it('adds by phone and shows the refreshed list', async () => {
    const f = setup();
    http.expectOne(URL).flush(ok([]));
    f.detectChanges();
    await type(f, '9000000001');
    (el(f, 'gate-staff-add') as HTMLButtonElement).click();
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ phone: '9000000001' });
    req.flush(ok([RAVI])); f.detectChanges();
    expect(el(f, 'gate-staff-s-1')).toBeTruthy();
  });

  it('a bad phone never reaches the server', async () => {
    const f = setup();
    http.expectOne(URL).flush(ok([]));
    f.detectChanges();
    await type(f, '12345');
    (el(f, 'gate-staff-add') as HTMLButtonElement).click(); f.detectChanges();
    http.expectNone(URL);
    expect(txt(el(f, 'gate-staff-action-error'))).toContain('10-digit');
  });

  it('says why an account cannot be added', async () => {
    const f = setup();
    http.expectOne(URL).flush(ok([]));
    f.detectChanges();
    await type(f, '9000000002');
    (el(f, 'gate-staff-add') as HTMLButtonElement).click();
    http.expectOne(URL).flush({ success: false, data: null, meta: null, errors: [{ code: 'Bad Request', message: 'USER_NOT_GATE_STAFF' }] }, { status: 400, statusText: 'Bad Request' });
    f.detectChanges();
    expect(txt(el(f, 'gate-staff-action-error'))).toContain('Caretaker or Security role');
  });

  it('removes only after a confirmation', () => {
    const f = setup();
    http.expectOne(URL).flush(ok([RAVI]));
    f.detectChanges();
    (el(f, 'gate-staff-remove') as HTMLButtonElement).click(); f.detectChanges();
    http.expectNone(URL + '/s-1');
    (el(f, 'gate-staff-confirm') as HTMLButtonElement).click();
    const req = http.expectOne(URL + '/s-1');
    expect(req.request.method).toBe('DELETE');
    req.flush(ok([])); f.detectChanges();
    expect(el(f, 'gate-staff-empty')).toBeTruthy();
  });
});
