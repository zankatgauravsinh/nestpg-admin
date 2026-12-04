/** Small presentation helpers shared by the owner page's tabs. */

export function kycLabel(s: string | null | undefined): string {
  return ({
    APPROVED: 'KYC approved', SUBMITTED: 'KYC to review', UNDER_REVIEW: 'KYC in review', REJECTED: 'KYC rejected',
  } as Record<string, string>)[s ?? ''] ?? 'No KYC yet';
}

export function kycClass(s: string | null | undefined): string {
  if (s === 'APPROVED') return 'bg-success-subtle text-success';
  if (s === 'REJECTED') return 'bg-danger-subtle text-danger';
  if (s === 'SUBMITTED' || s === 'UNDER_REVIEW') return 'bg-warning-subtle text-warning';
  return 'bg-canvas text-muted border border-border';
}

export function statusClass(s: string | null | undefined): string {
  switch (s) {
    case 'ACTIVE': case 'CONFIRMED': case 'CHECKED_IN': case 'CAPTURED': case 'SUCCESS': case 'PAID':
      return 'bg-success-subtle text-success';
    case 'SUSPENDED': case 'REJECTED': case 'CANCELLED': case 'FAILED': case 'NO_SHOW':
      return 'bg-danger-subtle text-danger';
    case 'PENDING': case 'PENDING_REVIEW': case 'DRAFT': case 'CREATED': case 'AUTHORIZED':
      return 'bg-warning-subtle text-warning';
    default:
      return 'bg-canvas text-muted border border-border';
  }
}

/** "PENDING_REVIEW" → "Pending review". */
export function humanize(code: string | null | undefined): string {
  if (!code) return '—';
  return code.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin', OPS_ADMIN: 'Operations Admin', FINANCE_ADMIN: 'Finance Admin', PG_OWNER: 'Owner',
};

/**
 * V3_051 — the person's roles besides the one this page is about, as chips
 * ("Also a resident"). Only consumer roles: staff never share a number.
 */
export function alsoRoleChips(roles: { role: string }[] | null | undefined, except: string): string[] {
  const label: Record<string, string> = { TENANT: 'Also a resident', PG_OWNER: 'Also an owner' };
  return (roles ?? []).filter((r) => r.role !== except && label[r.role]).map((r) => label[r.role]!);
}

/** Paisa (number or numeric string) → "₹1,234". */
export function rupees(paisa: number | string | null | undefined): string {
  const n = Number(paisa ?? 0) / 100;
  return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}
