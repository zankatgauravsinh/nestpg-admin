/**
 * A3 — the Admin capability vocabulary.
 *
 * These names are the backend's (`AdminCapability` in `@zurapo/users`), and the
 * VALUES a session holds are served by `GET /users/me` — the client never
 * derives them from a role table of its own. That is the whole point of A3: one
 * matrix, in one place, consulted by both sides. If the server says a session
 * has no capabilities (a non-admin, or an unknown role), every check here fails
 * closed.
 */
export type Capability =
  | 'PROPERTY_OPERATIONS'
  | 'PROPERTY_REVIEW_VIEW'
  | 'PROPERTY_REVIEW_DECISION'
  | 'USER_OPERATIONS'
  | 'OWNER_ADMINISTRATION'
  // 2026-12-04 — run an owner's account FOR them (Super + Ops): read the full
  // owner record, edit profile/email, upload KYC, create + submit listings.
  | 'OWNER_MANAGEMENT'
  | 'PROPERTY_ADMINISTRATION_VIEW'
  | 'KYC_OPERATIONS'
  | 'BOOKING_OPERATIONS'
  | 'FINANCIAL_OPERATIONS'
  | 'ROLE_ADMINISTRATION'
  | 'SYSTEM_ADMINISTRATION'
  | 'OPERATIONAL_READ'
  | 'COMMUNITY_OPERATIONS'
  // ADM-D.1 — the two deposit-dispute capabilities the backend already serves
  // (M-C.4.0): OPERATIONS = open / note / withdraw an admin case; RESOLUTION =
  // record a finding + effect and execute it. Reading needs only OPERATIONAL_READ.
  | 'DEPOSIT_DISPUTE_OPERATIONS'
  | 'DEPOSIT_DISPUTE_RESOLUTION'
  // zurapo.com launch page "Notify me" sign-ups (V3_049) — SUPER_ADMIN only.
  | 'LAUNCH_SUBSCRIBERS'
  // Marketing e-mail campaigns (V3_054) — SUPER + OPS; counts only, never contact details.
  | 'MARKETING_CAMPAIGNS'
  // Owner payouts (V3_060) — commission and tax rates: SUPER_ADMIN only. Finance
  // reads them, and runs the payout views, through FINANCIAL_OPERATIONS.
  | 'PAYOUT_SETTINGS_ADMINISTRATION';

/** The three Admin console roles, for display and for the staff role picker. */
export const ADMIN_ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  OPS_ADMIN: 'Operations Admin',
  FINANCE_ADMIN: 'Finance Admin',
};
