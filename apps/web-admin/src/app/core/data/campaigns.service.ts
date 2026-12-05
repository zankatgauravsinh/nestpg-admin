import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../api/api.service';

export type CampaignAudience = 'RESIDENT' | 'OWNER';
export type CampaignStatus = 'DRAFT' | 'SENDING' | 'SENT' | 'CANCELLED';

/** What an admin writes — plain text; the backend applies the Zurapo e-mail template. */
export interface CampaignInput {
  audience: CampaignAudience;
  subject: string;
  preheader?: string | null;
  heading: string;
  body: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
}

/** Counts only — the console never sees who opened or unsubscribed. */
export interface CampaignCounts {
  recipients: number; queued: number; sent: number; skipped: number; failed: number;
  opened: number; unsubscribed: number;
}

export interface Campaign {
  id: string;
  audience: CampaignAudience;
  subject: string;
  preheader: string | null;
  heading: string;
  body: string;
  ctaLabel: string | null;
  ctaUrl: string | null;
  /** Header image (public CDN URL) and its alt text, or null. */
  imageUrl: string | null;
  imageAlt: string | null;
  status: CampaignStatus;
  createdAt: string;
  updatedAt: string;
  sendStartedAt: string | null;
  sendFinishedAt: string | null;
  counts: CampaignCounts;
}

export interface CampaignList { items: Campaign[]; configured: boolean }
export interface CampaignPreview { subject: string; html: string; text: string }

/**
 * E-mail campaigns (V3_054) — SUPER + OPS (MARKETING_CAMPAIGNS). Marketing goes only
 * to people who opted in and verified their address; the backend decides the
 * audience and re-checks each person when their e-mail is sent.
 */
@Injectable({ providedIn: 'root' })
export class CampaignsService {
  private readonly api = inject(ApiService);
  private readonly base = '/admin/campaigns';

  list(): Observable<CampaignList> { return this.api.get<CampaignList>(this.base); }
  get(id: string): Observable<Campaign> { return this.api.get<Campaign>(`${this.base}/${id}`); }
  create(body: CampaignInput): Observable<Campaign> { return this.api.post<Campaign>(this.base, body); }
  update(id: string, body: CampaignInput): Observable<Campaign> { return this.api.put<Campaign>(`${this.base}/${id}`, body); }
  remove(id: string): Observable<{ deleted: true }> { return this.api.delete<{ deleted: true }>(`${this.base}/${id}`); }
  audienceCount(audience: CampaignAudience): Observable<{ audience: CampaignAudience; count: number }> {
    return this.api.get(`${this.base}/audience-count`, { audience });
  }
  /** Presigned PUT for a draft's header image (JPEG / PNG / GIF, at most 1 MB). */
  imageUploadUrl(id: string, contentType: string, sizeBytes: number): Observable<{ key: string; uploadUrl: string; expiresIn: number }> {
    return this.api.post(`${this.base}/${id}/image/upload-url`, { contentType, sizeBytes });
  }
  /** Attach the uploaded image, or change its alt text. */
  setImage(id: string, key: string, alt: string): Observable<Campaign> { return this.api.put<Campaign>(`${this.base}/${id}/image`, { key, alt }); }
  removeImage(id: string): Observable<Campaign> { return this.api.delete<Campaign>(`${this.base}/${id}/image`); }
  preview(id: string): Observable<CampaignPreview> { return this.api.get<CampaignPreview>(`${this.base}/${id}/preview`); }
  sendTest(id: string): Observable<{ sent: true }> { return this.api.post<{ sent: true }>(`${this.base}/${id}/test`, {}); }
  send(id: string, expectedCount: number): Observable<Campaign> { return this.api.post<Campaign>(`${this.base}/${id}/send`, { expectedCount }); }
  cancel(id: string): Observable<Campaign> { return this.api.post<Campaign>(`${this.base}/${id}/cancel`, {}); }
}
