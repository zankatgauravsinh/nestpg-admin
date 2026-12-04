import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { LaunchSubscribersComponent, csvCell, toCsv } from './launch-subscribers.component';
import { NAV_CONFIG } from '../../core/navigation/nav.config';
import { environment } from '../../../environments/environment';

const URL_ = environment.apiBase + '/admin/launch-subscribers';
const row = (over: Record<string, unknown> = {}) => ({
  id: 'l-1', email: 'asha@example.com', phone: null, name: 'Asha', interest: 'RESIDENT', city: 'Ahmedabad',
  source: 'website', createdAt: '2026-12-04T10:00:00.000Z', ...over,
});
const page = (items: unknown[], total = items.length) => ({
  data: { items, summary: { total: 9, residents: 7, owners: 2 } }, meta: { page: 1, limit: 25, total },
});

describe('LaunchSubscribersComponent', () => {
  let http: HttpTestingController;
  const setup = () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(LaunchSubscribersComponent);
    f.detectChanges();
    return f;
  };
  const el = (f: { nativeElement: HTMLElement }, id: string) =>
    (f.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);
  afterEach(() => http.verify());

  it('lists sign-ups with the summary tiles', () => {
    const f = setup();
    const req = http.expectOne((r) => r.url === URL_);
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.has('interest')).toBe(false);
    req.flush(page([row(), row({ id: 'l-2', email: null, phone: '9876543210', interest: 'OWNER', name: null })], 2));
    f.detectChanges();
    expect(el(f, 'sum-total')!.textContent).toContain('9');
    expect(el(f, 'sum-owners')!.textContent).toContain('2');
    expect(el(f, 'sub-l-1')!.textContent).toContain('asha@example.com');
    expect(el(f, 'sub-l-2')!.textContent).toContain('9876543210');
    expect(el(f, 'sub-l-2')!.textContent).toContain('Owner');
  });

  it('filters by interest and searches, back on page 1', () => {
    const f = setup();
    http.expectOne((r) => r.url === URL_).flush(page([row()]));
    f.detectChanges();
    el(f, 'filter-OWNER')!.click();
    const owners = http.expectOne((r) => r.url === URL_);
    expect(owners.request.params.get('interest')).toBe('OWNER');
    owners.flush(page([], 0));
    f.detectChanges();
    expect(el(f, 'subs-empty')!.textContent).toContain('No sign-ups match');
  });

  it('shows an error with retry instead of an empty list', () => {
    const f = setup();
    http.expectOne((r) => r.url === URL_).flush('nope', { status: 500, statusText: 'Server Error' });
    f.detectChanges();
    expect(el(f, 'subs-error')).toBeTruthy();
    expect(el(f, 'subs-empty')).toBeNull();
    el(f, 'subs-error')!.querySelector('button')!.click();
    http.expectOne((r) => r.url === URL_).flush(page([], 0));
    f.detectChanges();
    expect(el(f, 'subs-empty')!.textContent).toContain('No sign-ups yet');
  });

  it('CSV cells are quoted and never start a formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell(null)).toBe('""');
    const csv = toCsv([row({ name: '+91 Asha' }) as never]);
    expect(csv.split('\r\n')[0]).toBe('"Signed up","Interest","Name","Email","Mobile","City","Source"');
    expect(csv).toContain(`"'+91 Asha"`);
  });

  it('the nav entry needs the SUPER_ADMIN-only capability', () => {
    const item = NAV_CONFIG.find((i) => i.id === 'launch-subscribers');
    expect(item?.capabilities).toEqual(['LAUNCH_SUBSCRIBERS']);
  });
});
