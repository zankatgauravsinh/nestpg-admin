import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../api/api.service';
import { ApiResponse } from '../api/api.types';
import { environment } from '../../../environments/environment';

/**
 * Owner payouts Phase 1 (backend `libs/payouts`, V3_060). SHADOW mode: the ledger
 * records what each owner is owed; nothing is transferred. Errors reach the
 * caller — a failed read is never shown as "nothing owed".
 */
export type SettlementStatus =
  | 'PAYMENT_CAPTURED' | 'TRANSFER_CREATED' | 'TRANSFER_ON_HOLD' | 'ELIGIBLE_FOR_RELEASE' | 'RELEASE_REQUESTED'
  | 'SETTLEMENT_PROCESSED' | 'SETTLEMENT_FAILED' | 'RECONCILIATION_REQUIRED' | 'REVERSED';
export type ProfileStatus = 'SUBMITTED' | 'VERIFIED' | 'REJECTED' | 'MISSING';
export type GstClassification = 'UNCLASSIFIED' | 'COMMERCIAL_LODGING' | 'SHORT_STAY_LODGING' | 'RESIDENTIAL_DWELLING';

export interface OwnerBalance {
  ownerId: string; ownerName: string | null; phone: string; payoutProfileStatus: ProfileStatus; coolingUntil: string | null;
  onHoldPaisa: number; eligiblePaisa: number; recoverablePaisa: number;
  awaitingBreakdownCount: number; needsReviewCount: number; settlementCount: number;
}

export interface OwnerSettlement {
  id: string; paymentId: string; paymentNumber: string; paidAt: string; purpose: string; sourceType: string;
  ownerId: string; propertyId: string; propertyName: string; bookingId: string | null; bookingNumber: string | null;
  category: string; retainedCategory: string | null; grossPaisa: number; taxablePaisa: number | null; gstPaisa: number | null;
  gstLiableParty: string | null; commissionBps: number | null; commissionPaisa: number | null; commissionGstPaisa: number | null;
  tcsPaisa: number | null; tdsPaisa: number | null; operatorGstPaisa: number | null; ownerNetPaisa: number | null;
  ownerBalancePaisa: number; refundedGrossPaisa: number; recoverablePaisa: number;
  status: SettlementStatus; blockers: string[]; releaseRule: string | null; eligibleAt: string | null;
  /** Phase 3: where the owner's money is at the gateway (all zero while the rail is off). */
  transfer: { gatewayTransferId: string | null; heldPaisa?: number; releasedPaisa?: number; settledPaisa?: number; failed?: boolean };
}

export interface LedgerJournal {
  id: string; eventType: string; sourceType: string; sourceId: string; settlementId: string | null; bookingId: string | null;
  propertyId: string | null; occurredAt: string; details: Record<string, unknown> | null;
  postings: { account: string; ownerId: string | null; category: string | null; amountPaisa: number }[];
}

export interface PayoutException { type: string; ref: string; detail: Record<string, unknown> }

export interface PayoutProfile {
  id: string; ownerId: string; legalName: string; businessType: string; gstStatus: string; gstin: string | null;
  addressLine1: string; addressLine2: string | null; city: string; stateCode: string; pincode: string;
  bankAccountHolder: string; bankIfsc: string; bankAccountLast4: string; status: Exclude<ProfileStatus, 'MISSING'>;
  pendingChangeTypes: string[]; submittedAt: string; verifiedAt: string | null; rejectionReason: string | null; coolingUntil: string | null;
  ownerName?: string | null; ownerPhone?: string;
}
export interface PayoutProfileDetail extends PayoutProfile {
  kyc: { status: string; panName: string | null };
  nameMatchesPan: boolean; holderMatchesPan: boolean;
  events: { action: string; changeTypes: string[]; actorId: string; actorSide: 'OWNER' | 'ADMIN'; note: string | null; details: Record<string, unknown> | null; at: string }[];
}

export interface PropertyClassification {
  propertyId: string; name: string; city: string | null; status: string; ownerId: string; ownerName: string | null;
  classification: GstClassification; confirmed: boolean; confirmedAt: string | null; waitingSettlements: number;
}

export interface FeeRule { id: string; category: string; propertyId: string | null; propertyName: string | null; ownerId: string | null; commissionBps: number; effectiveFrom: string; note: string | null; createdBy: string | null; createdAt: string }
export interface TaxSetting { id: string; code: string; rateBps: number; effectiveFrom: string; caConfirmed: boolean; note: string | null; createdBy: string | null }
export interface GstRule { id: string; classification: string; ownerGstStatus: string; liableParty: string; rateBpsUpToSlab: number; rateBpsAboveSlab: number; slabDailyPaisa: number; effectiveFrom: string; caConfirmed: boolean; note: string | null }
export interface PayoutSettings { feeRules: FeeRule[]; taxSettings: TaxSetting[]; gstTreatmentRules: GstRule[] }

export interface LedgerPassResult {
  discovered: number; captured: number; depositsCaptured: number; refunds: number; refundFailures: number;
  reclassified: number; forfeitures: number; releaseUpdates: number; held: number;
  taxDocuments?: { supplyDocs: number; creditNotes: number; commissionDocs: number; skipped: number };
  rail?: RailPassResult;
}

/**
 * Phase 3 (V3_062): the payout rail = Razorpay Route. OFF = record only (Phases 1–2).
 * STUB = the local Razorpay stand-in of the test stack. TEST / LIVE are refused by this
 * build (Razorpay approval + CA sign-off first).
 */
export type RailMode = 'OFF' | 'STUB' | 'TEST' | 'LIVE';
export interface RailPassResult {
  mode: RailMode; busy?: boolean; accountsCreated: number; accountsSynced: number; accountsActivated: number; accountsNeedingAction: number;
  transfersCreated: number; transfersFailed: number; reversals: number; reversalsFailed: number; released: number; settled: number; reconciliation: number;
}
export interface RailOverview {
  requestedMode: string; effectiveMode: RailMode; blockers: string[]; cutoverAt: string | null;
  linkedAccounts: Record<string, number>; transfers: Record<string, number>;
  heldPaisa: number; releasedPaisa: number; settledPaisa: number; failedReversalPaisa: number;
}
export type LinkedAccountStatus =
  | 'PENDING_CREATE' | 'CREATE_UNCERTAIN' | 'CREATED' | 'UNDER_REVIEW' | 'NEEDS_CLARIFICATION' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED' | 'ACTION_REQUIRED';
export interface LinkedAccount {
  id: string; ownerId: string; railMode: RailMode; rail: string; referenceId: string; accountId: string | null; status: LinkedAccountStatus;
  bankLast4: string | null; requirements: unknown[]; lastError: string | null; activatedAt: string | null; checkedAt: string | null; updatedAt: string;
}
export interface OwnerTransferReversal { id: string; amountPaisa: number; phase: 'ON_HOLD' | 'RELEASED' | 'SETTLED'; status: 'PENDING' | 'DONE' | 'FAILED'; gatewayReversalId: string | null; error: string | null; createdAt: string }
export interface OwnerTransfer {
  id: string; status: 'PENDING_CREATE' | 'ON_HOLD' | 'RELEASED' | 'SETTLED' | 'FAILED'; railMode: RailMode; gatewayTransferId: string | null;
  amountPaisa: number; reversedPaisa: number; error: string | null; failureAcknowledgedAt: string | null; createdAt: string;
  releasedAt: string | null; settledAt: string | null; failedAt: string | null; gatewaySettlementId: string | null; reversals: OwnerTransferReversal[];
}

export interface SettlementQuery { status?: string; propertyId?: string; ownerId?: string; page?: number; limit?: number }

/** Phase 2 (V3_061): marketplace tax documents. SPECIMEN = drafts for the CA, Admin-only. */
export type TaxDocType = 'TAX_INVOICE' | 'BILL_OF_SUPPLY' | 'CREDIT_NOTE' | 'COMMISSION_INVOICE' | 'COMMISSION_CREDIT_NOTE';
export type TaxDocMode = 'SPECIMEN' | 'ISSUED';
export interface TaxDocument {
  id: string; docType: TaxDocType; mode: TaxDocMode; number: string; issuerType: 'OWNER' | 'ZURAPO'; ownerId: string; ownerName: string | null;
  recipientType: 'RESIDENT' | 'OWNER'; recipientName: string | null; supplierName: string | null; propertyId: string | null;
  propertyName: string | null; paymentId: string | null; paymentNumber: string | null; originalNumber: string | null;
  periodMonth: string | null; issueDate: string; supplyDate: string | null; placeOfSupply: string | null; gstLiableParty: string | null;
  taxablePaisa: number; cgstPaisa: number; sgstPaisa: number; igstPaisa: number; totalPaisa: number;
}
export interface TaxDocumentStatus {
  requestedMode: 'OFF' | 'SPECIMEN' | 'LIVE'; effectiveMode: TaxDocMode | null; liveBlockers: string[];
  issuer: { legalName: string | null; gstin: string | null; stateCode: string | null; address: string | null };
  counts: { mode: TaxDocMode; docType: TaxDocType; count: number }[];
}

@Injectable({ providedIn: 'root' })
export class PayoutsService {
  private readonly api = inject(ApiService);

  owners(): Observable<OwnerBalance[]> { return this.api.get<OwnerBalance[]>('/admin/payouts/owners'); }
  settlements(q: SettlementQuery = {}): Observable<ApiResponse<OwnerSettlement[]>> {
    return this.api.getPaged<OwnerSettlement[]>('/admin/payouts/settlements', { ...q });
  }
  ownerLedger(ownerId: string, page = 1, limit = 50): Observable<ApiResponse<LedgerJournal[]>> {
    return this.api.getPaged<LedgerJournal[]>(`/admin/payouts/owners/${ownerId}/ledger`, { page, limit });
  }
  exceptions(): Observable<PayoutException[]> { return this.api.get<PayoutException[]>('/admin/payouts/exceptions'); }
  runLedger(): Observable<LedgerPassResult> { return this.api.post<LedgerPassResult>('/admin/payouts/ledger/run', {}); }

  profiles(status?: string): Observable<PayoutProfile[]> {
    return this.api.get<PayoutProfile[]>('/admin/payouts/profiles', status ? { status } : undefined);
  }
  profile(ownerId: string): Observable<PayoutProfileDetail> { return this.api.get<PayoutProfileDetail>(`/admin/payouts/profiles/${ownerId}`); }
  verify(ownerId: string, note?: string): Observable<PayoutProfile> {
    return this.api.post<PayoutProfile>(`/admin/payouts/profiles/${ownerId}/verify`, note ? { note } : {});
  }
  reject(ownerId: string, reason: string): Observable<PayoutProfile> {
    return this.api.post<PayoutProfile>(`/admin/payouts/profiles/${ownerId}/reject`, { reason });
  }

  classifications(unconfirmedOnly: boolean, ownerId?: string): Observable<PropertyClassification[]> {
    const params: Record<string, string> = { unconfirmedOnly: String(unconfirmedOnly) };
    if (ownerId) params['ownerId'] = ownerId;
    return this.api.get<PropertyClassification[]>('/admin/payouts/properties/gst-classification', params);
  }
  confirmClassification(propertyId: string, classification: GstClassification): Observable<unknown> {
    return this.api.put(`/admin/payouts/properties/${propertyId}/gst-classification`, { classification });
  }

  settings(): Observable<PayoutSettings> { return this.api.get<PayoutSettings>('/admin/payouts/settings'); }
  addFeeRule(body: { category: string; commissionBps: number; propertyId?: string; ownerId?: string; effectiveFrom?: string; note?: string }): Observable<unknown> {
    return this.api.post('/admin/payouts/settings/fee-rules', body);
  }
  addTaxSetting(body: { code: string; rateBps: number; effectiveFrom?: string; caConfirmed?: boolean; note?: string }): Observable<unknown> {
    return this.api.post('/admin/payouts/settings/tax-settings', body);
  }

  taxDocumentStatus(): Observable<TaxDocumentStatus> { return this.api.get<TaxDocumentStatus>('/admin/payouts/tax-documents/status'); }
  taxDocuments(q: { ownerId?: string; docType?: string; mode?: string; page?: number; limit?: number }): Observable<ApiResponse<TaxDocument[]>> {
    const params: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') params[k] = v as string | number;
    return this.api.getPaged<TaxDocument[]>('/admin/payouts/tax-documents', params);
  }
  rail(): Observable<RailOverview> { return this.api.get<RailOverview>('/admin/payouts/rail'); }
  linkedAccount(ownerId: string): Observable<LinkedAccount | null> { return this.api.get<LinkedAccount | null>(`/admin/payouts/owners/${ownerId}/linked-account`); }
  /** ACTION_REQUIRED / CREATE_UNCERTAIN only: give the Razorpay account id to adopt it, or none to create it again. */
  retryLinkedAccount(ownerId: string, adoptAccountId?: string): Observable<LinkedAccount> {
    return this.api.post<LinkedAccount>(`/admin/payouts/owners/${ownerId}/linked-account/retry`, adoptAccountId ? { adoptAccountId } : {});
  }
  settlementTransfers(settlementId: string): Observable<OwnerTransfer[]> { return this.api.get<OwnerTransfer[]>(`/admin/payouts/settlements/${settlementId}/transfers`); }
  /** A failed transfer is never retried on its own: Finance acknowledges it and the next pass transfers again. */
  retryTransfer(settlementId: string): Observable<{ settlementId: string; acknowledged: number }> {
    return this.api.post<{ settlementId: string; acknowledged: number }>(`/admin/payouts/settlements/${settlementId}/retry-transfer`, {});
  }
  taxDocumentPdfUrl(id: string): string { return `${environment.apiBase}/admin/payouts/tax-documents/${id}/pdf`; }
}
