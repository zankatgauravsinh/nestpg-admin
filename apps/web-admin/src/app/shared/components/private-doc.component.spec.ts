import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PrivateDocComponent } from './private-doc.component';
import { environment } from '../../../environments/environment';

const url = (p: string) => environment.apiBase + p;
const ok = (data: unknown) => ({ success: true, data, meta: null, errors: [] });

/**
 * The reviewer KYC API (`GET /kyc/:userId/documents`) never returns storage keys,
 * so KYC tiles that passed `doc.s3Key` sent `presign-get` with no key and could
 * never open. KYC tiles now resolve by user + document id.
 */
describe('PrivateDocComponent', () => {
  let http: HttpTestingController;

  const make = (inputs: Record<string, unknown>) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(PrivateDocComponent);
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    f.detectChanges();
    return f;
  };
  const tile = (f: { nativeElement: HTMLElement }) => f.nativeElement.querySelector('button') as HTMLButtonElement;
  const settle = async (f: { detectChanges(): void; whenStable(): Promise<unknown> }) => { await f.whenStable(); f.detectChanges(); };

  afterEach(() => { http.verify(); vi.restoreAllMocks(); });

  it('KYC image: opens through the id-scoped signed link (never presign-get) in the lightbox', async () => {
    const f = make({ kycUserId: 'u-1', kycDocumentId: 'd-1', mediaType: 'image', label: 'PAN card' });
    tile(f).click();
    http.expectNone(url('/uploads/presign-get'));
    http.expectOne(url('/kyc/u-1/documents/d-1/url')).flush(ok({ url: 'https://signed.example/pan.jpg', expiresIn: 60 }));
    await settle(f);
    const imgs = [...f.nativeElement.querySelectorAll('img')].map((i) => (i as HTMLImageElement).getAttribute('src'));
    expect(imgs).toContain('https://signed.example/pan.jpg');
  });

  it('KYC pdf: the API’s mediaType decides — it opens in a new tab, not the image lightbox', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const f = make({ kycUserId: 'u-1', kycDocumentId: 'd-2', mediaType: 'pdf', label: 'Aadhaar' });
    tile(f).click();
    http.expectOne(url('/kyc/u-1/documents/d-2/url')).flush(ok({ url: 'https://signed.example/a.pdf', expiresIn: 60 }));
    await settle(f);
    expect(open).toHaveBeenCalledWith('https://signed.example/a.pdf', '_blank', 'noopener');
    expect(f.nativeElement.querySelector('.fixed img')).toBeNull();
  });

  it('a refused link shows the error on the tile', async () => {
    const f = make({ kycUserId: 'u-9', kycDocumentId: 'd-1', mediaType: 'image' });
    tile(f).click();
    http.expectOne(url('/kyc/u-9/documents/d-1/url')).flush(
      { success: false, data: null, meta: null, errors: [{ code: 'Forbidden', message: 'ACCESS_DENIED' }] },
      { status: 403, statusText: 'Forbidden' });
    await settle(f);
    expect(f.nativeElement.querySelector('[data-testid="private-doc-error"]')).not.toBeNull();
  });

  it('generic mode still resolves a storage key via presign-get', async () => {
    const f = make({ docKey: 'docs/x/lease.jpg', label: 'Lease' });
    tile(f).click();
    const req = http.expectOne(url('/uploads/presign-get'));
    expect(req.request.body).toEqual({ key: 'docs/x/lease.jpg' });
    req.flush(ok({ url: 'https://signed.example/lease.jpg', expiresIn: 60 }));
    await settle(f);
  });
});
