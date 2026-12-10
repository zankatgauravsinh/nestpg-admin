import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PaymentsFeedComponent } from './payments-feed.component';
import { environment } from '../../../environments/environment';

const BASE = environment.apiBase + '/payments';
const ROW = {
  id: 'p1', payment_number: 'PAY-1', booking_id: 'b1', invoice_id: null, payer_user_id: 'u1', property_id: 'pr1', purpose: 'RENT', method: 'UPI',
  status: 'SUCCESS', amount_paisa: '59000', allocated_paisa: '59000', refunded_paisa: '0', gateway: 'RAZORPAY', gateway_order_id: null,
  gateway_payment_id: null, notes: null, paid_at: '2026-12-10T10:00:00Z', created_at: '2026-12-10T10:00:00Z', booking_fee: true, acknowledgement: null,
};
const WRONG = { ...ROW, id: 'p2', payment_number: 'PAY-2', method: 'CASH', gateway: 'CASH', booking_fee: false, ack_requested: true,
  acknowledgement: { response: 'DISPUTED', note: 'I paid ₹5,000', at: '2026-12-10T11:00:00Z' } };

/** V3_063 — booking fees are not called rent, and a payment the resident reports as wrong can be found. */
describe('PaymentsFeedComponent — booking-fee mode', () => {
  it('labels the fee, lists payments reported wrong, and shows the resident’s reason', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(PaymentsFeedComponent); f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const list = () => http.expectOne((r) => r.url === BASE);
    const ok = (data: unknown) => ({ success: true, data, meta: { page: 1, limit: 20, total: 1 }, errors: [] });
    const first = list();
    expect(first.request.params.has('reportedWrong')).toBe(false);
    first.flush(ok([ROW])); f.detectChanges();
    expect(el.textContent).toContain('Booking fee');

    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Reported wrong')!.click(); f.detectChanges();
    const second = list();
    expect(second.request.params.get('reportedWrong')).toBe('true');
    expect(second.request.params.has('status')).toBe(false);
    second.flush(ok([WRONG])); f.detectChanges();
    expect(el.textContent).toContain('Resident says it’s wrong');

    f.componentInstance.open(WRONG as never);
    http.expectOne(BASE + '/p2').flush(ok({ ...WRONG, allocations: [], transactions: [], refunds: [] })); f.detectChanges();
    const answer = document.querySelector('[data-testid=resident-answer]');
    expect(answer?.textContent).toContain('Reported wrong');
    expect(answer?.textContent).toContain('I paid ₹5,000');
  });
});
