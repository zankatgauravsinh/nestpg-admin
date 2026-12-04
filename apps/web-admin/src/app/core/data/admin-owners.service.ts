import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../api/api.service';
import { ApiResponse } from '../api/api.types';
import { ApiBooking } from './bookings.service';
import { ApiPayment } from './payments.service';

/**
 * V3_051 — one person, many roles. A membership in `user_roles`: an owner may
 * also be a resident on the same phone, and the owner role can be suspended on
 * its own (the person's stays are untouched).
 */
export interface RoleMembership {
  role: string;
  status: 'ACTIVE' | 'SUSPENDED';
  /** How the role was added: SIGNUP / SELF_ENROLL (the person confirmed in an app) / ADMIN / STAFF / BACKFILL. */
  source: string;
  createdAt: string;
}

/** A property owner as `/admin/owners` projects it (A4 + owner management). */
export interface AdminOwner {
  id: string;
  phone: string;
  email: string | null;
  status: string;
  phoneVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  onboarding: { phoneVerified: boolean; hasPassword: boolean; loginable: boolean };
  properties: { total: number; draft: number; pendingReview: number; active: number };
  /** Profile name, null until someone fills it in. */
  name: string | null;
  /** `user_kyc.status`; NOT_STARTED when there is no record. */
  kycStatus: string;
  /** V3_051 — every role the person holds (always includes PG_OWNER here). */
  roles: RoleMembership[];
}

export interface CreateOwnerPayload { phone: string; email?: string }

/** The create response carries the OTP-sent message alongside the new owner. */
export interface CreateOwnerResult { message: string; owner: AdminOwner }

/** The owner portal's profile fields. The login phone is never editable here. */
export interface OwnerProfile {
  fullName: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  addressLine1: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  occupation: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
}

export type OwnerChecklistKey =
  | 'PHONE_VERIFIED' | 'PROFILE_NAME' | 'KYC_DOCUMENTS' | 'KYC_APPROVED' | 'FIRST_PROPERTY' | 'LISTING_LIVE';

/** `GET /admin/owners/:id/details` — the whole owner record in one call. */
export interface OwnerDetails {
  owner: AdminOwner;
  profile: OwnerProfile;
  kyc: {
    status: string; submittedAt: string | null; reviewedAt: string | null; rejectionReason: string | null; documents: number;
    /**
     * V3_051 — APPROVED, but by the person's PG owner (enough for a stay), not
     * by Zurapo staff. Listing needs a staff approval: confirm it on the KYC tab.
     */
    needsStaffConfirmation: boolean;
  };
  stats: {
    beds: { total: number; occupied: number; available: number };
    currentResidents: number;
    bookings: { upcoming: number; checkedIn: number };
  };
  checklist: { key: OwnerChecklistKey; done: boolean }[];
}

/** What staff did for an owner, plus KYC decisions (newest first). */
export interface OwnerActivity {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  details: Record<string, unknown>;
  actor: { id: string; name: string | null; role: string } | null;
  createdAt: string;
}

/** Profile edit: any subset of the profile fields, plus email ('' clears it). */
export type OwnerProfileUpdate = Partial<Record<keyof OwnerProfile, string | null>> & { email?: string };

/** The owner portal's KYC document types. */
export const OWNER_KYC_DOC_TYPES = [
  { type: 'AADHAAR_FRONT', label: 'Aadhaar (front)' },
  { type: 'AADHAAR_BACK', label: 'Aadhaar (back)' },
  { type: 'PAN', label: 'PAN card' },
] as const;

/** A resident row from `GET /residents` (the roster), as far as this page needs it. */
export interface OwnerResidentRow {
  tenantId: string;
  fullName: string | null;
  phone: string;
  kycStatus: string;
  totalStays: number;
  lastCheckInDate: string | null;
  currentBooking: ApiBooking | null;
}

/**
 * Property owners. Reading the directory and acting for an owner is
 * OWNER_MANAGEMENT (Super + Ops); creating and suspending owner ACCOUNTS is
 * OWNER_ADMINISTRATION (Super). The backend enforces both. Errors propagate so
 * the UI can tell "could not load" from "nothing there".
 */
@Injectable({ providedIn: 'root' })
export class AdminOwnersService {
  private readonly api = inject(ApiService);

  list(page = 1, limit = 20, q?: string): Observable<ApiResponse<AdminOwner[]>> {
    return this.api.getPaged<AdminOwner[]>('/admin/owners', { page, limit, ...(q?.trim() ? { q: q.trim() } : {}) });
  }

  get(id: string): Observable<AdminOwner> {
    return this.api.get<AdminOwner>(`/admin/owners/${id}`);
  }

  details(id: string): Observable<OwnerDetails> {
    return this.api.get<OwnerDetails>(`/admin/owners/${id}/details`);
  }

  activity(id: string): Observable<OwnerActivity[]> {
    return this.api.get<OwnerActivity[]>(`/admin/owners/${id}/activity`);
  }

  /** Never the phone. Returns the refreshed record. */
  updateProfile(id: string, body: OwnerProfileUpdate): Observable<OwnerDetails> {
    return this.api.put<OwnerDetails>(`/admin/owners/${id}/profile`, body);
  }

  /** Register a document already PUT to `kyc/{ownerId}/` (presign scope `kyc`, entity = the owner). */
  addKycDocument(id: string, docType: string, key: string): Observable<{ id: string; docType: string; status: string }> {
    return this.api.post(`/admin/owners/${id}/kyc/documents`, { docType, key });
  }

  /** No password is sent or returned: the owner completes OTP onboarding. */
  create(payload: CreateOwnerPayload): Observable<CreateOwnerResult> {
    return this.api.post<CreateOwnerResult>('/admin/owners', payload);
  }

  setStatus(id: string, status: 'ACTIVE' | 'SUSPENDED'): Observable<AdminOwner> {
    return this.api.put<AdminOwner>(`/admin/owners/${id}/status`, { status });
  }

  // ── the owner's operational records, narrowed server-side by `ownerId` ──
  bookings(ownerId: string, page = 1, limit = 20): Observable<ApiResponse<ApiBooking[]>> {
    return this.api.getPaged<ApiBooking[]>('/bookings', { ownerId, page, limit });
  }

  residents(ownerId: string, page = 1, limit = 20): Observable<ApiResponse<OwnerResidentRow[]>> {
    return this.api.getPaged<OwnerResidentRow[]>('/residents', { ownerId, page, limit });
  }

  payments(ownerId: string, page = 1, limit = 20): Observable<ApiResponse<ApiPayment[]>> {
    return this.api.getPaged<ApiPayment[]>('/payments', { ownerId, page, limit });
  }
}
