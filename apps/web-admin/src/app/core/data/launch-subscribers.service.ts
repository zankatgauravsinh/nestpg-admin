import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../api/api.service';
import { ApiResponse } from '../api/api.types';

export type LaunchInterest = 'RESIDENT' | 'OWNER';

/** A "Notify me" sign-up from the zurapo.com launch page, as `/admin/launch-subscribers` projects it. */
export interface LaunchSubscriber {
  id: string;
  email: string | null;
  phone: string | null;
  name: string | null;
  interest: LaunchInterest;
  city: string | null;
  source: string;
  createdAt: string;
}

export interface LaunchSubscriberSummary {
  total: number;
  residents: number;
  owners: number;
}

export interface LaunchSubscriberPage {
  items: LaunchSubscriber[];
  summary: LaunchSubscriberSummary;
}

export interface LaunchSubscriberQuery {
  page?: number;
  limit?: number;
  interest?: LaunchInterest | '';
  search?: string;
}

/**
 * Launch sign-ups (V3_049). SUPER_ADMIN only: the backend's LAUNCH_SUBSCRIBERS
 * capability refuses everyone else; the route guard and nav only avoid offering it.
 */
@Injectable({ providedIn: 'root' })
export class LaunchSubscribersService {
  private readonly api = inject(ApiService);

  list(q: LaunchSubscriberQuery): Observable<ApiResponse<LaunchSubscriberPage>> {
    const params: Record<string, string | number> = { page: q.page ?? 1, limit: q.limit ?? 25 };
    if (q.interest) params['interest'] = q.interest;
    if (q.search?.trim()) params['search'] = q.search.trim();
    return this.api.getPaged<LaunchSubscriberPage>('/admin/launch-subscribers', params);
  }
}
