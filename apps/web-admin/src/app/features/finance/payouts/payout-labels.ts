/** Plain-language labels for the owner-payout codes the API returns. */

export const SETTLEMENT_STATUS: Record<string, string> = {
  PAYMENT_CAPTURED: 'On hold',
  TRANSFER_CREATED: 'Transfer created',
  TRANSFER_ON_HOLD: 'Transfer on hold',
  ELIGIBLE_FOR_RELEASE: 'Ready to release',
  RELEASE_REQUESTED: 'Release requested',
  SETTLEMENT_PROCESSED: 'Settled to bank',
  SETTLEMENT_FAILED: 'Settlement failed',
  RECONCILIATION_REQUIRED: 'Needs review',
  REVERSED: 'Reversed (refunded)',
};

export const SETTLEMENT_TONE: Record<string, 'neutral' | 'warning' | 'success' | 'danger'> = {
  PAYMENT_CAPTURED: 'neutral', TRANSFER_CREATED: 'neutral', TRANSFER_ON_HOLD: 'warning', ELIGIBLE_FOR_RELEASE: 'success',
  RELEASE_REQUESTED: 'success', SETTLEMENT_PROCESSED: 'success', SETTLEMENT_FAILED: 'danger', RECONCILIATION_REQUIRED: 'danger', REVERSED: 'neutral',
};

/** Why a settlement is waiting (release-rule blockers + capture holds). */
export const BLOCKER: Record<string, string> = {
  AWAITING_CHECK_IN: 'Waiting for check-in',
  NO_SHOW_REVIEW: 'No-show — needs review',
  CANCELLATION_REFUND_PENDING: 'Cancellation refund pending',
  REFUND_APPROVAL_PENDING: 'Refund waiting for approval',
  REFUND_IN_PROGRESS: 'Refund in progress',
  DEPOSIT_DISPUTE_OPEN: 'Deposit dispute open',
  PAYMENT_UNDER_REVIEW: 'Payment under review',
  BOOKING_FEE_MISMATCH: 'Booking fee doesn’t match the booking',
  PAYMENT_UNAPPLIED: 'Payment not fully applied to an invoice',
  OWNER_SUSPENDED: 'Owner suspended',
  PAYOUT_PROFILE_MISSING: 'Owner has no payout details',
  PAYOUT_PROFILE_NOT_VERIFIED: 'Payout details not verified',
  PROPERTY_GST_UNCLASSIFIED: 'Property GST type not confirmed',
  GST_TREATMENT_MISSING: 'No GST rule for this property and owner',
  GST_TREATMENT_REVIEW: 'GST treatment needs CA review',
  COOLING_PERIOD: '72-hour pause after a bank change',
  NOT_YET_DUE: 'Not yet due',
  REFUND_EXCEEDS_CAPTURE: 'Refunds exceed the payment',
  REFUND_AFTER_CANCELLATION_RECLASS: 'Refund after the cancellation was settled',
  LINKED_ACCOUNT_MISSING: 'Owner has no Razorpay linked account yet',
  LINKED_ACCOUNT_NOT_ACTIVE: 'Razorpay linked account not active',
  TRANSFER_FAILED: 'Transfer failed — Finance must retry',
  TRANSFER_REVERSED_OUTSIDE_ZURAPO: 'Transfer reversed outside Zurapo',
  TRANSFER_RELEASED_OUTSIDE_ZURAPO: 'Transfer released outside Zurapo',
};

export const RELEASE_RULE: Record<string, string> = {
  CHECK_IN_PLUS_24H: 'Check-in + 24 h',
  CAPTURE_PLUS_3D: 'Payment + 3 days',
  CAPTURE_PLUS_3D_AFTER_CHECK_IN: 'Payment + 3 days, after check-in + 24 h',
  CANCELLED_PLUS_24H: 'Cancellation + 24 h',
  DEPOSIT_SETTLED_PLUS_24H: 'Deposit settlement + 24 h',
  MANUAL_REVIEW: 'Manual review',
};

export const CATEGORY: Record<string, string> = {
  ACCOMMODATION_RENT: 'Rent', BOOKING_FEE: 'Booking fee', CANCELLATION_CHARGE: 'Cancellation charge', PENALTY: 'Penalty', UTILITY: 'Utility',
  MAINTENANCE: 'Maintenance', DEPOSIT: 'Deposit', DEPOSIT_FORFEITURE: 'Deposit deduction', OTHER: 'Other',
};

export const PROFILE_STATUS: Record<string, string> = {
  SUBMITTED: 'Waiting for verification', VERIFIED: 'Verified', REJECTED: 'Rejected', MISSING: 'Not set up',
};

export const CHANGE_TYPE: Record<string, string> = {
  INITIAL: 'First submission', BANK: 'Bank account', GSTIN: 'GST registration', LEGAL_ENTITY: 'Legal name / business type', ADDRESS: 'Address',
};

export const BUSINESS_TYPE: Record<string, string> = {
  INDIVIDUAL: 'Individual', PROPRIETORSHIP: 'Proprietorship', PARTNERSHIP: 'Partnership', LLP: 'LLP', COMPANY: 'Company',
  HUF: 'HUF', TRUST: 'Trust', OTHER: 'Other',
};

export const GST_STATUS: Record<string, string> = {
  REGISTERED: 'GST registered', NOT_REGISTERED: 'Not GST registered', LIABLE_NOT_REGISTERED: 'Liable but not registered',
};

export const GST_CLASSIFICATION: Record<string, string> = {
  UNCLASSIFIED: 'Not classified',
  COMMERCIAL_LODGING: 'Commercial lodging (PG / hostel)',
  SHORT_STAY_LODGING: 'Short-stay lodging',
  RESIDENTIAL_DWELLING: 'Residential dwelling (exempt)',
};

export const LIABLE_PARTY: Record<string, string> = {
  OWNER: 'Owner pays GST', OPERATOR_9_5: 'Zurapo pays GST (s.9(5))', EXEMPT: 'Exempt', REVIEW: 'Needs CA review', NONE: '—',
};

export const TAX_CODE: Record<string, string> = {
  COMMISSION_GST: 'GST on Zurapo commission', GST_TCS: 'GST TCS (s.52)', ECOM_TDS: 'E-commerce TDS (s.393)',
};

export const EXCEPTION_TYPE: Record<string, string> = {
  JOURNAL_UNBALANCED: 'A ledger entry doesn’t balance',
  SETTLEMENT_NEEDS_REVIEW: 'Settlement needs review',
  SETTLEMENT_GROSS_MISMATCH: 'Settlement amount differs from the payment',
  REFUND_NOT_IN_LEDGER: 'Refund not yet in the ledger (over 1 hour)',
  REFUNDED_TOTAL_MISMATCH: 'Refunded total differs from the refunds',
  TRANSFER_FAILED: 'A transfer to an owner failed',
  REVERSAL_REFUSED_OWNER_OWES: 'Refund could not be pulled back — the owner owes it',
  LINKED_ACCOUNT_NEEDS_ACTION: 'Owner’s Razorpay account needs action',
  TRANSFER_STUCK_IN_FLIGHT: 'Transfer or reversal unconfirmed (over 1 hour)',
};

export const EVENT_TYPE: Record<string, string> = {
  CAPTURE: 'Payment split', DEPOSIT_CAPTURE: 'Deposit received', REFUND: 'Refund', DEPOSIT_REFUND: 'Deposit refund',
  REFUND_FAILED: 'Refund failed (reversed)', DEPOSIT_REFUND_FAILED: 'Deposit refund failed (reversed)',
  CANCELLATION_RECLASS: 'Cancellation charge', DEPOSIT_FORFEITURE: 'Deposit deduction to owner',
  TRANSFER_CREATED: 'Transferred (on hold)', TRANSFER_RELEASED: 'Hold lifted', TRANSFER_SETTLED: 'Paid to owner’s bank',
  TRANSFER_REVERSED: 'Transfer pulled back', TRANSFER_FAILED: 'Transfer failed',
};

export const ACCOUNT: Record<string, string> = {
  PA_CLEARING: 'Gateway clearing', OWNER_PAYABLE: 'Owed to owner', OWNER_TRANSFERRED_HELD: 'Transferred, on hold',
  OWNER_SETTLED: 'Settled to owner', OWNER_RECOVERABLE: 'To recover from owner', COMMISSION_REVENUE: 'Zurapo commission',
  COMMISSION_GST_PAYABLE: 'GST on commission', ACCOMMODATION_GST_PAYABLE: 'Accommodation GST (Zurapo)', GST_TCS_PAYABLE: 'GST TCS',
  INCOME_TAX_TDS_PAYABLE: 'TDS', CUSTOMER_DEPOSIT_LIABILITY: 'Deposits held for residents', REFUND_LIABILITY: 'Refunds owed',
  GATEWAY_FEE_EXPENSE: 'Gateway fees',
};

export const label = (map: Record<string, string>, code: string | null | undefined): string => (code ? map[code] ?? code : '—');
export const pct = (bps: number | null | undefined): string => (bps == null ? '—' : `${(bps / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })} %`);

export const TAX_DOC_TYPE: Record<string, string> = {
  TAX_INVOICE: 'Tax invoice', BILL_OF_SUPPLY: 'Bill of supply', CREDIT_NOTE: 'Credit note',
  COMMISSION_INVOICE: 'Commission invoice', COMMISSION_CREDIT_NOTE: 'Commission credit note',
};
export const LIVE_BLOCKER: Record<string, string> = {
  ZURAPO_LEGAL_NAME_MISSING: 'Zurapo’s legal name is not set',
  ZURAPO_GSTIN_MISSING: 'Zurapo’s GSTIN is not set',
  ZURAPO_ADDRESS_MISSING: 'Zurapo’s registered address is not set',
  ZURAPO_STATE_MISSING: 'Zurapo’s state of registration is not set',
  TAX_RATES_NOT_CA_CONFIRMED: 'Commission GST / TCS / TDS rates are not CA-confirmed',
  GST_RULES_NOT_CA_CONFIRMED: 'GST treatment rules are not CA-confirmed',
};

/** Phase 3 — the payout rail (Razorpay Route). */
export const RAIL_MODE: Record<string, string> = {
  OFF: 'Record only', STUB: 'Test rail (local Razorpay stand-in)', TEST: 'Razorpay test mode', LIVE: 'Live transfers',
};
export const RAIL_BLOCKER: Record<string, string> = {
  STUB_PRELOAD_NOT_ACTIVE: 'The local Razorpay stand-in is not active in this API',
  STUB_KEY_REQUIRED: 'The test rail needs the stand-in’s key',
  RAIL_MODE_NOT_ENABLED_IN_THIS_BUILD: 'This build cannot make real transfers',
  RAZORPAY_ROUTE_NOT_APPROVED: 'Razorpay has not approved Route for Zurapo',
  CA_NOT_SIGNED_OFF: 'The CA has not signed off the tax rates',
  RAIL_CUTOVER_NOT_SET: 'No start date for transfers is set',
  UNKNOWN_MODE: 'Unknown rail setting',
};
export const LINKED_ACCOUNT_STATUS: Record<string, string> = {
  PENDING_CREATE: 'Being created', CREATE_UNCERTAIN: 'Creation unconfirmed — check Razorpay', CREATED: 'Created, setting up',
  UNDER_REVIEW: 'Under Razorpay review', NEEDS_CLARIFICATION: 'Razorpay needs more information', ACTIVE: 'Active',
  SUSPENDED: 'Suspended by Razorpay', REJECTED: 'Rejected by Razorpay', ACTION_REQUIRED: 'Needs Finance action', MISSING: 'Not created yet',
};
export const TRANSFER_STATUS: Record<string, string> = {
  PENDING_CREATE: 'Being made', ON_HOLD: 'On hold', RELEASED: 'Released — waiting for pay-out', SETTLED: 'Paid to bank', FAILED: 'Failed',
};
export const REVERSAL_PHASE: Record<string, string> = { ON_HOLD: 'from the held transfer', RELEASED: 'before pay-out', SETTLED: 'after pay-out' };
export const REVERSAL_STATUS: Record<string, string> = { PENDING: 'Pending', DONE: 'Pulled back', FAILED: 'Refused — owner owes it' };
