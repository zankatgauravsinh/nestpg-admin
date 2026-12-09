/** Extracts a human message from the Zurapo error envelope `{ errors: [{code,message}] }`. */
export function apiErrorMessage(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const body = (e as { error?: unknown })?.error as
    | { errors?: { message?: string }[]; message?: string | string[] }
    | undefined;
  if (body?.errors?.length && body.errors[0]?.message) return humanize(body.errors[0].message!);
  if (Array.isArray(body?.message)) return body!.message[0];
  if (typeof body?.message === 'string') return body.message;
  return fallback;
}

function humanize(code: string): string {
  const map: Record<string, string> = {
    INVALID_CREDENTIALS: 'Incorrect phone or password.',
    PAYOUT_PROFILE_VERIFIER_MUST_DIFFER: 'The person who entered these payout details can’t verify them. Ask another admin.',
    PAYOUT_PROFILE_NOT_SUBMITTED: 'These payout details were already decided. Refresh the list.',
    PAYOUT_PROFILE_NOT_FOUND: 'This owner hasn’t entered payout details.',
    EFFECTIVE_FROM_IN_PAST: 'A rate can’t start in the past. Leave the date blank to start now.',
    NO_COMMISSION_ON_DEPOSITS: 'Deposits never carry commission.',
    FEE_RULE_SCOPE_AMBIGUOUS: 'Choose a property or an owner, not both.',
    GST_CLASSIFICATION_REQUIRED: 'Choose a GST type.',
    USER_NOT_GATE_STAFF: 'This account doesn’t have the Caretaker or Security role. Give it that role first.',
    STAFF_USER_NOT_FOUND: 'No account uses this phone number.',
    STAFF_ACCOUNT_NOT_ACTIVE: 'This account is suspended or deleted.',
    GATE_STAFF_NOT_ASSIGNED: 'This person doesn’t work at this property.',
    INVALID_OTP: 'That code is incorrect or has expired.',
    OTP_EXPIRED: 'That code has expired. Request a new one.',
    OTP_RATE_LIMIT_EXCEEDED: 'Too many attempts. Try again in a few minutes.',
    USER_ALREADY_EXISTS: 'An account with this phone already exists.',
    PHONE_ALREADY_REGISTERED: 'An account with this phone already exists.',
    Unauthorized: 'Incorrect phone or password.',
    KYC_NOT_REVIEWABLE: 'This KYC is already decided or not yet submitted.',
    KYC_RECORD_NOT_FOUND: 'No KYC record found for this resident.',
    REJECTION_REASON_REQUIRED: 'A rejection reason is required.',
    TARGET_BED_NOT_AVAILABLE: 'That bed is no longer available.',
    BED_NUMBER_EXISTS_IN_ROOM: 'A bed with that number already exists in the room.',
    RECONCILIATION_ALREADY_RESOLVED: 'Someone has already resolved this case.',
    PAYMENT_ALREADY_SETTLED: 'Another capture has already settled this payment. Refund this one in Razorpay, then close the case.',
    GATEWAY_PAYMENT_NOT_CAPTURED: 'Razorpay no longer shows this money as captured, so it can’t be accepted.',
    GATEWAY_AMOUNT_CHANGED: 'Razorpay now reports a different amount from this case, so it can’t be accepted. Check the payment in Razorpay.',
    GATEWAY_RECORD_MISMATCH: 'Razorpay’s record doesn’t belong to this order, so it can’t be accepted. Check the payment in Razorpay.',
    CURRENCY_NOT_ACCEPTABLE: 'The money was captured in another currency. Refund it in Razorpay, then close the case.',
    GATEWAY_REFUND_NOT_COMPLETE: 'Razorpay doesn’t show this money as fully refunded yet, so the case can’t be closed.',
    REFUND_EXCEEDS_UNAPPLIED: 'That’s more than is still unapplied. Refresh the list: it may already have been refunded.',
    LOCATION_INCOMPLETE: 'The map pin is incomplete. Place it again.',
    LOCATION_OUTSIDE_INDIA: 'That pin isn’t in India. Move it to the property’s entrance.',
    PROPERTY_HAS_NO_LOCATION: 'This property isn’t pinned on the map yet. The owner pins it in the Owner app: Edit property, then Address.',
    BED_DAILY_RATE_NOT_SET: 'This bed has no daily rate yet, so it can’t take a new booking. Ask the owner to set it.',
    BED_WITHOUT_DAILY_PRICE: 'Every bed needs a daily rate before this listing can be approved. Ask the owner to set the missing daily rates.',
    // V3_051: an approval by the PG the person stays at doesn't count — confirm it on the owner's KYC tab.
    // A-G3 / A-G11 (2026-12-06)
    STAFF_ACCOUNT_REQUIRES_SUPER_ADMIN: 'Only a super admin can change a staff account. Use Staff Management.',
    CANNOT_SUSPEND_SELF: 'You can’t change the status of your own account.',
    CANNOT_DEMOTE_SELF: 'You can’t remove your own super admin role.',
    USER_NOT_FOUND: 'That account no longer exists.',
    REVIEW_MODERATION_ADMIN_ONLY: 'Only Zurapo admins can moderate reviews.',
    CANNOT_FLAG_OWN_REVIEW: 'You can’t report your own review.',
    REVIEW_NOT_FLAGGABLE: 'Only published reviews can be reported.',
    OWNER_NOT_VERIFIED: 'The owner’s KYC must be approved by Zurapo before their listings can go for review. If it shows “KYC to confirm”, confirm it on their KYC tab.',
    // V3_051: one person can be an owner and a resident, but never at their own property.
    OWN_PROPERTY: 'This person owns that property, so they can’t book or review it.',
    PROPERTY_HAS_NO_BEDS: 'Add at least one bed before submitting this listing.',
    PROPERTY_HAS_NO_PHOTOS: 'Add at least one property photo before submitting this listing.',
    ROOM_WITHOUT_PHOTOS: 'Every listed room needs a photo before this listing can be submitted.',
    ALREADY_SUBMITTED: 'This listing is already in review or live.',
    EMAIL_ALREADY_REGISTERED: 'Another account already uses this email.',
    KYC_ALREADY_APPROVED: 'This KYC is already approved, so no new documents can be added.',
    INSUFFICIENT_ROLE: 'Your role can’t do this.',
    // A-G22 (2026-12-06) — four-eyes on refunds and dispute outcomes.
    REFUND_APPROVER_MUST_DIFFER: 'You asked for this refund, so another admin has to approve it.',
    REFUND_APPROVAL_ALREADY_PENDING: 'A refund for this payment is already waiting for approval. Approve or withdraw that one first.',
    REFUND_REQUEST_NOT_PENDING: 'This refund request has already been decided. Refresh the list.',
    REFUND_REQUEST_NOT_FOUND: 'That refund request no longer exists.',
    REFUND_GATEWAY_MISMATCH: 'Razorpay already holds a refund for this payment that isn’t in our records. Check the payment in Razorpay before refunding again.',
    REFUND_GATEWAY_STATE_UNKNOWN: 'Razorpay’s list of refunds for this payment couldn’t be read in full, so no refund was sent. Try again later.',
    DISPUTE_EXECUTOR_MUST_DIFFER: 'You resolved this case, so another admin has to apply its outcome.',
    // A-G7 / A-G8 / A-G13
    CORPORATE_AGREEMENT_NOT_OPEN: 'This agreement is no longer open for new beds.',
    EMPLOYEE_NOT_FOUND: 'That employee account doesn’t exist or is suspended.',
    HR_USER_NOT_ACCOUNT_CONTACT: 'The HR user must be the corporate account’s HR contact.',
    UPLOAD_SCOPE_STAFF_ONLY: 'Only Zurapo staff can upload this kind of document.',
    INVALID_OBJECT_KEY: 'That file reference isn’t valid.',
    RESERVATION_ROLE_NOT_ALLOWED: 'Your role can’t hold beds.',
  };
  return map[code] ?? code.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}
