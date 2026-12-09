import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { OwnerPayoutsComponent } from './owner-payouts.component';
import { PayoutVerificationComponent } from './payout-verification.component';
import { PayoutSettingsComponent } from './payout-settings.component';
import { TaxDocumentsComponent } from './tax-documents.component';
import { SessionStore } from '../../../core/auth/session.store';
import { CurrentUser } from '../../../core/models/role.model';
import { Capability } from '../../../core/models/capability.model';
import { environment } from '../../../../environments/environment';

const API = environment.apiBase;
const FINANCE: Capability[] = ['FINANCIAL_OPERATIONS', 'OPERATIONAL_READ'];
const SUPER: Capability[] = [...FINANCE, 'PAYOUT_SETTINGS_ADMINISTRATION'];

const user = (capabilities: Capability[]): CurrentUser => ({
  id: 'u-1', name: 'Fin', email: 'f@zurapo.test', role: 'SUPER_ADMIN',
  backendRole: 'FINANCE_ADMIN', initials: 'F', organization: 'Zurapo', capabilities,
});
const ok = (data: unknown, meta: unknown = null) => ({ success: true, data, meta, errors: [] });
const el = (f: { nativeElement: HTMLElement }, id: string) => f.nativeElement.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

const OWNER = {
  ownerId: 'o-1', ownerName: 'Kunal Modi', phone: '9811000001', payoutProfileStatus: 'VERIFIED', coolingUntil: null,
  onHoldPaisa: 750476, eligiblePaisa: 1500952, recoverablePaisa: 0, awaitingBreakdownCount: 1, needsReviewCount: 0, settlementCount: 4,
};
const SETTLEMENT = {
  id: 's-1', paymentId: 'p-1', paymentNumber: 'PAY-202612-0190', paidAt: '2026-12-09T10:00:00Z', purpose: 'RENT', sourceType: 'payment',
  ownerId: 'o-1', propertyId: 'pr-1', propertyName: 'Maple Nivas', bookingId: 'b-1', bookingNumber: 'NPG2612-000101',
  category: 'ACCOMMODATION_RENT', retainedCategory: null, grossPaisa: 800000, taxablePaisa: 761905, gstPaisa: 38095, gstLiableParty: 'OWNER',
  commissionBps: 500, commissionPaisa: 38095, commissionGstPaisa: 6857, tcsPaisa: 3810, tdsPaisa: 762, operatorGstPaisa: 0,
  ownerNetPaisa: 750476, ownerBalancePaisa: 750476, refundedGrossPaisa: 0, recoverablePaisa: 0,
  status: 'PAYMENT_CAPTURED', blockers: ['AWAITING_CHECK_IN'], releaseRule: 'CHECK_IN_PLUS_24H', eligibleAt: null, transfer: { gatewayTransferId: null },
};

describe('Owner payouts (Admin)', () => {
  let http: HttpTestingController;
  const setup = <T>(cmp: Type<T>, caps: Capability[] = FINANCE) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(SessionStore).setUser(user(caps));
    const f = TestBed.createComponent(cmp);
    f.detectChanges();
    return f;
  };
  afterEach(() => http.verify());

  describe('OwnerPayoutsComponent', () => {
    it('says plainly that nothing is transferred, and shows owner balances', () => {
      const f = setup(OwnerPayoutsComponent);
      http.expectOne(API + '/admin/payouts/owners').flush(ok([OWNER]));
      http.expectOne(API + '/admin/payouts/exceptions').flush(ok([]));
      f.detectChanges();
      expect(norm(el(f, 'shadow-banner')?.textContent)).toContain('no money is moved');
      expect(norm(el(f, 'tile-on-hold')?.textContent)).toContain('7,504.76');
      expect(norm(el(f, 'owners-table')?.textContent)).toContain('Kunal Modi');
      expect(norm(el(f, 'owners-table')?.textContent)).toContain('Verified');
    });

    it('a failed read is an error with a retry — never "nothing owed"', () => {
      const f = setup(OwnerPayoutsComponent);
      http.expectOne(API + '/admin/payouts/owners').flush({ errors: [{ code: 'X', message: 'boom' }] }, { status: 500, statusText: 'x' });
      http.expectOne(API + '/admin/payouts/exceptions').flush(ok([]));
      f.detectChanges();
      expect(el(f, 'owners-error')).toBeTruthy();
      expect(el(f, 'owners-empty')).toBeNull();
      expect(el(f, 'tile-on-hold')).toBeNull();
    });

    it('the Payments tab lists splits and opens the breakdown with the reason it waits', () => {
      const f = setup(OwnerPayoutsComponent);
      http.expectOne(API + '/admin/payouts/owners').flush(ok([OWNER]));
      http.expectOne(API + '/admin/payouts/exceptions').flush(ok([]));
      f.detectChanges();
      el(f, 'tab-settlements')!.click();
      f.detectChanges();
      http.expectOne((r) => r.url === API + '/admin/payouts/settlements').flush(ok([SETTLEMENT], { page: 1, limit: 25, total: 1, totalPages: 1 }));
      f.detectChanges();
      el(f, 'settlement-s-1')!.click();
      f.detectChanges();
      const b = norm(el(f, 'breakdown-s-1')?.textContent);
      expect(b).toContain('Zurapo commission (5 %)');
      expect(b).toContain('7,504.76');
      expect(b).toContain('Waiting for check-in');
      expect(b).toContain('Not created (payouts are off)');
    });

    it('after a cancellation the split is labelled "at payment" and the balance now is shown', () => {
      const f = setup(OwnerPayoutsComponent);
      http.expectOne(API + '/admin/payouts/owners').flush(ok([OWNER]));
      http.expectOne(API + '/admin/payouts/exceptions').flush(ok([]));
      f.detectChanges();
      el(f, 'tab-settlements')!.click();
      f.detectChanges();
      http.expectOne((r) => r.url === API + '/admin/payouts/settlements').flush(ok([{ ...SETTLEMENT, refundedGrossPaisa: 400000,
        retainedCategory: 'CANCELLATION_CHARGE', ownerBalancePaisa: 397714, blockers: [] }], { page: 1, limit: 25, total: 1, totalPages: 1 }));
      f.detectChanges();
      el(f, 'settlement-s-1')!.click();
      f.detectChanges();
      const b = norm(el(f, 'breakdown-s-1')?.textContent);
      expect(b).toContain('Owner’s share at payment₹7,504.76');
      expect(norm(el(f, 'balance-now')?.parentElement?.textContent)).toContain('Owner balance now₹3,977.14');
    });

    it('"Update now" runs the ledger pass and refreshes', () => {
      const f = setup(OwnerPayoutsComponent);
      http.expectOne(API + '/admin/payouts/owners').flush(ok([]));
      http.expectOne(API + '/admin/payouts/exceptions').flush(ok([]));
      f.detectChanges();
      el(f, 'run-ledger')!.click();
      const req = http.expectOne(API + '/admin/payouts/ledger/run');
      expect(req.request.method).toBe('POST');
      req.flush(ok({ discovered: 2, captured: 1, depositsCaptured: 0, refunds: 0, refundFailures: 0, reclassified: 0, forfeitures: 0, releaseUpdates: 1, held: 1 }));
      http.expectOne(API + '/admin/payouts/owners').flush(ok([OWNER]));
      http.expectOne(API + '/admin/payouts/exceptions').flush(ok([]));
      f.detectChanges();
      expect(norm(el(f, 'run-result')?.textContent)).toContain('2 new payments, 1 split');
    });

    it('shows reconciliation exceptions with a count', () => {
      const f = setup(OwnerPayoutsComponent);
      http.expectOne(API + '/admin/payouts/owners').flush(ok([]));
      http.expectOne(API + '/admin/payouts/exceptions').flush(ok([{ type: 'REFUND_NOT_IN_LEDGER', ref: 'r-1', detail: { amount_paisa: 100 } }]));
      f.detectChanges();
      el(f, 'tab-exceptions')!.click();
      f.detectChanges();
      expect(norm(el(f, 'exceptions-list')?.textContent)).toContain('Refund not yet in the ledger');
    });
  });

  describe('PayoutVerificationComponent', () => {
    const PROFILE = {
      id: 'pp-1', ownerId: 'o-1', legalName: 'Kunal Modi', businessType: 'INDIVIDUAL', gstStatus: 'REGISTERED', gstin: '27ABCDE1234F1Z5',
      addressLine1: '1 Road', addressLine2: null, city: 'Pune', stateCode: '27', pincode: '411001', bankAccountHolder: 'Kunal Modi',
      bankIfsc: 'HDFC0001234', bankAccountLast4: '5678', status: 'SUBMITTED', pendingChangeTypes: ['BANK'], submittedAt: '2026-12-09T10:00:00Z',
      verifiedAt: null, rejectionReason: null, coolingUntil: null, ownerName: 'Kunal Modi', ownerPhone: '9811000001',
    };
    const DETAIL = { ...PROFILE, kyc: { status: 'APPROVED', panName: 'KUNAL MODI' }, nameMatchesPan: true, holderMatchesPan: true, events: [] };
    const PROP = { propertyId: 'pr-1', name: 'Maple Nivas', city: 'Pune', status: 'ACTIVE', ownerId: 'o-1', ownerName: 'Kunal Modi',
      classification: 'COMMERCIAL_LODGING', confirmed: false, confirmedAt: null, waitingSettlements: 2 };

    const open = () => {
      const f = setup(PayoutVerificationComponent);
      http.expectOne((r) => r.url === API + '/admin/payouts/profiles' && r.params.get('status') === 'SUBMITTED').flush(ok([PROFILE]));
      http.expectOne((r) => r.url === API + '/admin/payouts/properties/gst-classification' && r.params.get('unconfirmedOnly') === 'true').flush(ok([PROP]));
      f.detectChanges();
      return f;
    };

    it('a bank change warns about the 72-hour pause; verify posts and refreshes the queue', () => {
      const f = open();
      el(f, 'profile-o-1')!.click();
      http.expectOne(API + '/admin/payouts/profiles/o-1').flush(ok(DETAIL));
      f.detectChanges();
      expect(norm(el(f, 'bank-change-note')?.textContent)).toContain('72 hours');
      expect(norm(el(f, 'name-checks')?.textContent)).toContain('Legal name matches the PAN name');
      el(f, 'verify')!.click();
      const req = http.expectOne(API + '/admin/payouts/profiles/o-1/verify');
      expect(req.request.method).toBe('POST');
      req.flush(ok({ ...PROFILE, status: 'VERIFIED' }));
      http.expectOne((r) => r.url === API + '/admin/payouts/profiles').flush(ok([]));
      f.detectChanges();
      expect(norm(el(f, 'decision-done')?.textContent)).toContain('verified');
    });

    it('reject needs a reason, and a server refusal is shown in words', () => {
      const f = open();
      el(f, 'profile-o-1')!.click();
      http.expectOne(API + '/admin/payouts/profiles/o-1').flush(ok(DETAIL));
      f.detectChanges();
      expect((el(f, 'reject') as HTMLButtonElement).disabled).toBe(true);
      el(f, 'verify')!.click();
      http.expectOne(API + '/admin/payouts/profiles/o-1/verify')
        .flush({ errors: [{ code: 'Forbidden', message: 'PAYOUT_PROFILE_VERIFIER_MUST_DIFFER' }] }, { status: 403, statusText: 'Forbidden' });
      f.detectChanges();
      expect(norm(el(f, 'decision-error')?.textContent)).toContain('Ask another admin');
    });

    it('confirms the owner’s proposed GST type', () => {
      const f = open();
      el(f, 'tab-gst')!.click();
      f.detectChanges();
      expect(norm(el(f, 'gst-table')?.textContent)).toContain('2 payments waiting');
      el(f, 'gst-confirm-pr-1')!.click();
      const req = http.expectOne(API + '/admin/payouts/properties/pr-1/gst-classification');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ classification: 'COMMERCIAL_LODGING' });
      req.flush(ok({ id: 'pr-1' }));
      f.detectChanges();
      expect(el(f, 'gst-empty')).toBeTruthy();
    });
  });

  describe('PayoutSettingsComponent', () => {
    const SETTINGS = {
      feeRules: [{ id: 'f-1', category: 'ACCOMMODATION_RENT', propertyId: null, propertyName: null, ownerId: null, commissionBps: 500, effectiveFrom: '2025-12-31T18:30:00Z', note: null, createdBy: null, createdAt: '' }],
      taxSettings: [{ id: 't-1', code: 'COMMISSION_GST', rateBps: 1800, effectiveFrom: '2025-12-31T18:30:00Z', caConfirmed: false, note: null, createdBy: null }],
      gstTreatmentRules: [{ id: 'g-1', classification: 'COMMERCIAL_LODGING', ownerGstStatus: 'REGISTERED', liableParty: 'OWNER', rateBpsUpToSlab: 500, rateBpsAboveSlab: 1800, slabDailyPaisa: 750000, effectiveFrom: '', caConfirmed: false, note: null }],
    };

    it('Finance reads the rates but gets no form', () => {
      const f = setup(PayoutSettingsComponent, FINANCE);
      http.expectOne(API + '/admin/payouts/settings').flush(ok(SETTINGS));
      f.detectChanges();
      expect(norm(el(f, 'fee-rules')?.textContent)).toContain('5 %');
      expect(norm(el(f, 'tax-settings')?.textContent)).toContain('Not yet');
      expect(norm(el(f, 'gst-rules')?.textContent)).toContain('7,500.00/day');
      expect(el(f, 'read-only-note')).toBeTruthy();
      expect(el(f, 'fee-form')).toBeNull();
    });

    it('Super Admin adds a rate in basis points', async () => {
      const f = setup(PayoutSettingsComponent, SUPER);
      http.expectOne(API + '/admin/payouts/settings').flush(ok(SETTINGS));
      f.detectChanges();
      expect(el(f, 'fee-form')).toBeTruthy();
      f.componentInstance.fee = { category: 'ACCOMMODATION_RENT', percent: 5.5, from: '', note: '' };
      f.componentInstance.addFee();
      const req = http.expectOne(API + '/admin/payouts/settings/fee-rules');
      expect(req.request.body).toEqual({ category: 'ACCOMMODATION_RENT', commissionBps: 550, effectiveFrom: undefined, note: undefined });
      req.flush(ok({ id: 'f-2' }));
      http.expectOne(API + '/admin/payouts/settings').flush(ok(SETTINGS));
      f.detectChanges();
      expect(norm(el(f, 'save-done')?.textContent)).toContain('5.5 %');
    });
  });

  describe('TaxDocumentsComponent', () => {
    const DOC = {
      id: 'd-1', docType: 'TAX_INVOICE', mode: 'SPECIMEN', number: 'SZP/2627/000001', issuerType: 'OWNER', ownerId: 'o-1', ownerName: 'Kunal Modi',
      recipientType: 'RESIDENT', recipientName: 'Harsh Dave', supplierName: 'Kunal Modi', propertyId: 'pr-1', propertyName: 'Maple Nivas',
      paymentId: 'p-1', paymentNumber: 'PAY-202612-0190', originalNumber: null, periodMonth: null, issueDate: '2026-12-10', supplyDate: '2026-12-10',
      placeOfSupply: '24', gstLiableParty: 'OWNER', taxablePaisa: 761905, cgstPaisa: 19047, sgstPaisa: 19048, igstPaisa: 0, totalPaisa: 800000,
    };
    const STATUS = {
      requestedMode: 'SPECIMEN', effectiveMode: 'SPECIMEN', liveBlockers: ['ZURAPO_GSTIN_MISSING', 'TAX_RATES_NOT_CA_CONFIRMED'],
      issuer: { legalName: null, gstin: null, stateCode: null, address: null }, counts: [],
    };

    it('says these are specimens and what blocks going live; lists documents with exact amounts', () => {
      const f = setup(TaxDocumentsComponent);
      http.expectOne(API + '/admin/payouts/tax-documents/status').flush(ok(STATUS));
      http.expectOne((r) => r.url === API + '/admin/payouts/tax-documents').flush(ok([DOC, {
        ...DOC, id: 'd-2', docType: 'COMMISSION_INVOICE', number: 'SZC/2627/000001', issuerType: 'ZURAPO', supplierName: 'Zurapo',
        recipientName: 'Kunal Modi', periodMonth: '2026-11', paymentNumber: null, propertyName: null, gstLiableParty: null,
        taxablePaisa: 38095, cgstPaisa: 0, sgstPaisa: 0, igstPaisa: 6857, totalPaisa: 44952,
      }], { page: 1, limit: 25, total: 2, totalPages: 1 }));
      f.detectChanges();
      expect(norm(el(f, 'mode-banner')?.textContent)).toContain('Specimens only');
      expect(norm(el(f, 'live-blockers')?.textContent)).toContain('Zurapo’s GSTIN is not set');
      expect(norm(el(f, 'live-blockers')?.textContent)).toContain('not CA-confirmed');
      const row = norm(el(f, 'doc-d-1')?.textContent);
      expect(row).toContain('SZP/2627/000001');
      expect(row).toContain('Kunal Modi → Harsh Dave');
      expect(row).toContain('380.95');
      expect(row).toContain('CGST + SGST');
      expect(row).toContain('8,000.00');
      expect(norm(el(f, 'doc-d-2')?.textContent)).toContain('Commission 2026-11');
      expect(norm(el(f, 'doc-d-2')?.textContent)).toContain('IGST');
      expect(norm(el(f, 'docs-total')?.textContent)).toBe('2 documents');
    });

    it('a type filter asks the server again from page 1', () => {
      const f = setup(TaxDocumentsComponent);
      http.expectOne(API + '/admin/payouts/tax-documents/status').flush(ok(STATUS));
      http.expectOne((r) => r.url === API + '/admin/payouts/tax-documents').flush(ok([DOC], { page: 1, limit: 25, total: 1, totalPages: 1 }));
      f.detectChanges();
      el(f, 'filter-CREDIT_NOTE')!.click();
      const req = http.expectOne((r) => r.url === API + '/admin/payouts/tax-documents');
      expect(req.request.params.get('docType')).toBe('CREDIT_NOTE');
      expect(req.request.params.get('page')).toBe('1');
      req.flush(ok([], { page: 1, limit: 25, total: 0, totalPages: 0 }));
      f.detectChanges();
      expect(el(f, 'docs-empty')).toBeTruthy();
    });

    it('a failed read is an error with retry, not "no documents"', () => {
      const f = setup(TaxDocumentsComponent);
      http.expectOne(API + '/admin/payouts/tax-documents/status').flush(ok(STATUS));
      http.expectOne((r) => r.url === API + '/admin/payouts/tax-documents').flush({ success: false, errors: [{ code: 'X', message: 'boom' }] }, { status: 500, statusText: 'err' });
      f.detectChanges();
      expect(el(f, 'docs-error')).toBeTruthy();
      expect(el(f, 'docs-empty')).toBeNull();
    });

    it('LIVE that is refused says so', () => {
      const f = setup(TaxDocumentsComponent);
      http.expectOne(API + '/admin/payouts/tax-documents/status').flush(ok({ ...STATUS, requestedMode: 'LIVE', effectiveMode: null }));
      http.expectOne((r) => r.url === API + '/admin/payouts/tax-documents').flush(ok([], { page: 1, limit: 25, total: 0, totalPages: 0 }));
      f.detectChanges();
      expect(norm(el(f, 'mode-banner')?.textContent)).toContain('Live is switched on but refused');
    });

    it('opens the PDF from the server', () => {
      const f = setup(TaxDocumentsComponent);
      http.expectOne(API + '/admin/payouts/tax-documents/status').flush(ok(STATUS));
      http.expectOne((r) => r.url === API + '/admin/payouts/tax-documents').flush(ok([DOC], { page: 1, limit: 25, total: 1, totalPages: 1 }));
      f.detectChanges();
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      el(f, 'pdf-d-1')!.click();
      http.expectOne(API + '/admin/payouts/tax-documents/d-1/pdf').flush(new Blob(['%PDF'], { type: 'application/pdf' }));
      expect(open).toHaveBeenCalled();
      open.mockRestore();
    });
  });
});
