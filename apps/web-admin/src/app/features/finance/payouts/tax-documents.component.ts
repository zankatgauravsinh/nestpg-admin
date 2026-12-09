import { ChangeDetectionStrategy, Component, inject, input, OnInit, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/components/icon.component';
import { InrPipe } from '../../../shared/pipes/inr.pipe';
import { apiErrorMessage } from '../../../core/http/api-error';
import { PayoutsService, type TaxDocument, type TaxDocumentStatus } from '../../../core/data/payouts.service';
import { LIVE_BLOCKER, TAX_DOC_TYPE, label } from './payout-labels';

/**
 * Finance → Owner payouts → Tax documents (Phase 2, plan §3.7.1). The invoices issued
 * in owners' names, Zurapo's s.9(5) invoices, credit notes and monthly commission
 * invoices. In SPECIMEN mode these are drafts for the CA — only staff see them.
 */
@Component({
  selector: 'os-tax-documents',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, InrPipe],
  template: `
    <div class="p-4 sm:p-6 max-w-[1400px] mx-auto">
      <a routerLink="/finance/owner-payouts" class="text-[13px] text-accent">← Owner payouts</a>
      <header class="mt-2 mb-4">
        <p class="text-[11px] font-semibold tracking-wider text-accent uppercase">Finance</p>
        <h1 class="text-2xl font-bold text-content">Tax documents</h1>
        <p class="text-sm text-muted mt-1 max-w-3xl">
          Invoices for each online payment in the owner’s name (or Zurapo’s, when it pays the GST under s.9(5)), credit notes for refunds,
          and Zurapo’s monthly commission invoice to each owner.
        </p>
      </header>

      @if (statusError(); as e) { <p class="mb-3 text-sm text-danger" data-testid="status-error">{{ e }}</p> }
      @if (status(); as st) {
        @if (st.effectiveMode === 'ISSUED') {
          <div data-testid="mode-banner" class="mb-4 rounded-xl border border-success/40 bg-success-subtle p-3 text-[13px] text-content">
            <span class="font-semibold">Live.</span> Documents are issued to residents and owners.
          </div>
        } @else {
          <div data-testid="mode-banner" class="mb-4 rounded-xl border border-warning/40 bg-warning-subtle p-3 flex gap-2 items-start">
            <os-icon name="info" [size]="18" />
            <div class="text-[13px] text-content">
              @if (st.requestedMode === 'OFF') {
                <p><span class="font-semibold">Off.</span> No tax documents are being made.</p>
              } @else if (st.requestedMode === 'LIVE') {
                <p><span class="font-semibold">Live is switched on but refused</span> — nothing is being issued until these are fixed:</p>
              } @else {
                <p><span class="font-semibold">Specimens only.</span> These are drafts for the CA to review. Owners and residents don’t see them,
                  and their numbers (starting with S) are not a real series. To go live:</p>
              }
              @if (st.liveBlockers.length) {
                <ul class="list-disc pl-5 mt-1" data-testid="live-blockers">
                  @for (b of st.liveBlockers; track b) { <li>{{ blockerLabel(b) }}</li> }
                </ul>
              }
            </div>
          </div>
        }
      }

      <div class="flex flex-wrap gap-2 mb-3" role="group" aria-label="Document type">
        @for (f of filters; track f.id) {
          <button (click)="setType(f.id)" [attr.data-testid]="'filter-' + (f.id || 'all')" [attr.aria-pressed]="docType() === f.id"
                  [class]="'h-8 px-3 rounded-full border text-[12px] ' + (docType() === f.id ? 'bg-accent text-white border-accent' : 'bg-panel border-border text-content')">
            {{ f.label }}
          </button>
        }
      </div>

      @if (error(); as e) {
        <div class="rounded-xl border border-border bg-panel p-6 text-center" data-testid="docs-error">
          <p class="text-sm text-danger">{{ e }}</p>
          <button (click)="load()" class="mt-2 h-8 px-3 rounded-lg border border-border text-[13px]">Try again</button>
        </div>
      } @else if (loading() && !docs().length) {
        <p class="text-sm text-muted" data-testid="docs-loading">Loading…</p>
      } @else if (!docs().length) {
        <p class="rounded-xl border border-border bg-panel p-6 text-center text-sm text-muted" data-testid="docs-empty">No documents yet.</p>
      } @else {
        <div class="rounded-xl border border-border bg-panel overflow-x-auto">
          <table class="w-full text-[13px]" data-testid="docs-table">
            <thead class="text-[11px] uppercase tracking-wide text-faint">
              <tr class="border-b border-border">
                <th class="text-left font-medium px-3 py-2">Number</th>
                <th class="text-left font-medium px-3 py-2">Type</th>
                <th class="text-left font-medium px-3 py-2">Issued by → to</th>
                <th class="text-left font-medium px-3 py-2">For</th>
                <th class="text-right font-medium px-3 py-2">Taxable</th>
                <th class="text-right font-medium px-3 py-2">GST</th>
                <th class="text-right font-medium px-3 py-2">Total</th>
                <th class="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              @for (d of docs(); track d.id) {
                <tr class="border-b border-border last:border-0" [attr.data-testid]="'doc-' + d.id">
                  <td class="px-3 py-2 font-mono text-[12px]">{{ d.number }}<div class="text-faint font-sans">{{ d.issueDate }}</div></td>
                  <td class="px-3 py-2">
                    {{ typeLabel(d.docType) }}
                    @if (d.gstLiableParty === 'OPERATOR_9_5') { <span class="ml-1 text-[11px] text-muted">s.9(5)</span> }
                    @if (d.originalNumber) { <div class="text-[11px] text-muted">against {{ d.originalNumber }}</div> }
                  </td>
                  <td class="px-3 py-2">{{ d.supplierName }} → {{ d.recipientName }}</td>
                  <td class="px-3 py-2 text-muted">
                    @if (d.periodMonth) { Commission {{ d.periodMonth }} }
                    @else { {{ d.propertyName }}@if (d.paymentNumber) { · {{ d.paymentNumber }} } }
                  </td>
                  <td class="px-3 py-2 text-right tabular-nums">{{ d.taxablePaisa | inr: 'exact' }}</td>
                  <td class="px-3 py-2 text-right tabular-nums">
                    {{ (d.cgstPaisa + d.sgstPaisa + d.igstPaisa) | inr: 'exact' }}
                    <div class="text-[11px] text-faint">{{ d.igstPaisa ? 'IGST' : (d.cgstPaisa || d.sgstPaisa) ? 'CGST + SGST' : '' }}</div>
                  </td>
                  <td class="px-3 py-2 text-right tabular-nums font-semibold">{{ d.totalPaisa | inr: 'exact' }}</td>
                  <td class="px-3 py-2 text-right">
                    <button (click)="openPdf(d)" [disabled]="pdfLoading() === d.id" [attr.data-testid]="'pdf-' + d.id"
                            class="h-8 px-3 rounded-lg border border-border text-[12px] disabled:opacity-60">
                      {{ pdfLoading() === d.id ? 'Opening…' : 'PDF' }}
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="flex items-center justify-between mt-3 text-[13px] text-muted">
          <span data-testid="docs-total">{{ total() }} document{{ total() === 1 ? '' : 's' }}</span>
          <div class="flex gap-2">
            <button (click)="go(page() - 1)" [disabled]="page() <= 1" class="h-8 px-3 rounded-lg border border-border disabled:opacity-50">Previous</button>
            <button (click)="go(page() + 1)" [disabled]="page() >= totalPages()" class="h-8 px-3 rounded-lg border border-border disabled:opacity-50">Next</button>
          </div>
        </div>
      }
      @if (pdfError(); as e) { <p class="mt-2 text-sm text-danger" data-testid="pdf-error">{{ e }}</p> }
    </div>
  `,
})
export class TaxDocumentsComponent implements OnInit {
  private readonly svc = inject(PayoutsService);
  private readonly http = inject(HttpClient);

  /** `?ownerId=` from the owner page (router input binding). */
  readonly ownerId = input<string | undefined>(undefined);

  readonly filters = [
    { id: '', label: 'All' }, { id: 'TAX_INVOICE', label: 'Tax invoices' }, { id: 'BILL_OF_SUPPLY', label: 'Bills of supply' },
    { id: 'CREDIT_NOTE', label: 'Credit notes' }, { id: 'COMMISSION_INVOICE', label: 'Commission invoices' },
    { id: 'COMMISSION_CREDIT_NOTE', label: 'Commission credit notes' },
  ];
  readonly status = signal<TaxDocumentStatus | null>(null);
  readonly statusError = signal<string | null>(null);
  readonly docs = signal<TaxDocument[]>([]);
  readonly docType = signal('');
  readonly page = signal(1);
  readonly total = signal(0);
  readonly totalPages = signal(1);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly pdfLoading = signal<string | null>(null);
  readonly pdfError = signal<string | null>(null);

  ngOnInit(): void {
    this.svc.taxDocumentStatus().subscribe({
      next: (s) => this.status.set(s),
      error: (e) => this.statusError.set(apiErrorMessage(e, 'Could not load the document mode.')),
    });
    this.load();
  }

  load(): void {
    this.loading.set(true); this.error.set(null);
    this.svc.taxDocuments({ ownerId: this.ownerId(), docType: this.docType() || undefined, page: this.page(), limit: 25 }).subscribe({
      next: (r) => {
        this.loading.set(false); this.docs.set(r.data ?? []);
        this.total.set(r.meta?.total ?? 0); this.totalPages.set(Math.max(1, r.meta?.totalPages ?? 1));
      },
      error: (e) => { this.loading.set(false); this.error.set(apiErrorMessage(e, 'Could not load tax documents.')); },
    });
  }
  setType(t: string): void { this.docType.set(t); this.page.set(1); this.load(); }
  go(p: number): void { this.page.set(p); this.load(); }

  openPdf(d: TaxDocument): void {
    this.pdfLoading.set(d.id); this.pdfError.set(null);
    this.http.get(this.svc.taxDocumentPdfUrl(d.id), { responseType: 'blob' }).subscribe({
      next: (blob) => { this.pdfLoading.set(null); const url = URL.createObjectURL(blob); window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 30000); },
      error: () => { this.pdfLoading.set(null); this.pdfError.set('Could not open the PDF.'); },
    });
  }

  typeLabel(t: string): string { return label(TAX_DOC_TYPE, t); }
  blockerLabel(b: string): string { return label(LIVE_BLOCKER, b); }
}
