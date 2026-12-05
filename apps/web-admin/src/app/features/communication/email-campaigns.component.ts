import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  Campaign, CampaignAudience, CampaignInput, CampaignStatus, CampaignsService,
} from '../../core/data/campaigns.service';
import { apiErrorMessage } from '../../core/http/api-error';
import { IconComponent } from '../../shared/components/icon.component';

const POLL_MS = 5_000;

/** The first error code of the Zurapo error envelope, and its `details`. */
export function apiErrorCode(e: unknown): { code?: string; details?: Record<string, unknown> } {
  const first = ((e as { error?: { errors?: Array<{ code?: string; details?: Record<string, unknown> }> } })?.error?.errors ?? [])[0];
  return { code: first?.code, details: first?.details };
}

/** What the backend accepts for a header image (e-mail-safe types, at most 1 MB). */
export const IMAGE_MAX_BYTES = 1024 * 1024;
const IMAGE_WIDTH = 1200;

/**
 * Make a picked photo e-mail-ready in the browser: at most 1200px wide (twice the
 * 600px e-mail column, sharp on phones), JPEG on a white background, under 1 MB.
 * GIFs are kept as they are (they may be animated) if they are small enough.
 */
export async function prepareEmailImage(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|gif)$/.test(file.type)) throw new Error('Choose a JPEG, PNG or GIF image.');
  if (file.type === 'image/gif') {
    if (file.size > IMAGE_MAX_BYTES) throw new Error('This GIF is larger than 1 MB. Use a smaller one, or a JPEG.');
    return file;
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, IMAGE_WIDTH / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', quality));
    if (blob && blob.size <= IMAGE_MAX_BYTES) return blob;
  }
  throw new Error('This image is too detailed to fit in 1 MB. Try a simpler or smaller one.');
}

const AUDIENCE_LABEL: Record<CampaignAudience, string> = { RESIDENT: 'Residents', OWNER: 'Owners' };
const AUDIENCE_HINT: Record<CampaignAudience, string> = {
  RESIDENT: 'Residents who asked for news and offers — new PGs, deals, updates.',
  OWNER: 'Owners who asked for product news and tips.',
};
const STATUS_LABEL: Record<CampaignStatus, string> = { DRAFT: 'Draft', SENDING: 'Sending', SENT: 'Sent', CANCELLED: 'Cancelled' };

const blank = (): CampaignInput => ({ audience: 'RESIDENT', subject: '', preheader: '', heading: '', body: '', ctaLabel: '', ctaUrl: '' });
const inputOf = (c: Campaign): CampaignInput => ({
  audience: c.audience, subject: c.subject, preheader: c.preheader ?? '', heading: c.heading, body: c.body,
  ctaLabel: c.ctaLabel ?? '', ctaUrl: c.ctaUrl ?? '',
});
/** Empty optional fields are sent as absent, not as empty strings. */
export function cleanInput(d: CampaignInput): CampaignInput {
  const opt = (v: string | null | undefined) => (v ?? '').trim() || undefined;
  return {
    audience: d.audience, subject: d.subject.trim(), heading: d.heading.trim(), body: d.body.trim(),
    preheader: opt(d.preheader), ctaLabel: opt(d.ctaLabel), ctaUrl: opt(d.ctaUrl),
  };
}

/**
 * Email campaigns (V3_054) — marketing e-mail to people who opted in.
 *
 *   list   — every campaign with its status and counts (sent / opened / unsubscribed);
 *            refreshes itself while one is sending.
 *   editor — audience, subject, preview line, heading, body (plain text, a blank
 *            line starts a paragraph), optional button. Shows how many people the
 *            audience reaches now (opted in + verified address). Save the draft,
 *            preview it, send a test to yourself, then send — confirming the
 *            number. If the audience changed in between, the backend refuses and
 *            the new number is shown to confirm again.
 */
@Component({
  selector: 'os-email-campaigns',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, IconComponent, RouterLink],
  template: `
    <div class="p-4 sm:p-6 max-w-[1200px] mx-auto">
      @if (view() === 'list') {
        <header class="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p class="text-[11px] font-semibold tracking-wider text-accent uppercase">Communication</p>
            <h1 class="text-2xl font-bold text-content">Email campaigns</h1>
            <p class="text-sm text-muted mt-1">News and offers by email — only to people who opted in and verified their address.</p>
          </div>
          <button (click)="openNew()" data-testid="new-campaign"
                  class="h-10 px-4 rounded-lg bg-accent text-white text-sm font-semibold inline-flex items-center gap-2 shrink-0">
            <os-icon name="add" [size]="18" /> New campaign
          </button>
        </header>

        @if (configured() === false) {
          <p class="mb-4 rounded-xl border border-warning/40 bg-warning-subtle px-4 py-3 text-sm text-content" data-testid="not-configured">
            Marketing email isn’t switched on yet (no marketing sender is set up). You can write drafts; test and send become available once it is.
          </p>
        }

        @if (loading()) {
          <div class="rounded-xl border border-border bg-panel p-10 text-center" data-testid="campaigns-loading"><p class="text-sm text-muted">Loading campaigns…</p></div>
        } @else if (error(); as err) {
          <div class="rounded-xl border border-danger/40 bg-danger-subtle p-8 text-center" data-testid="campaigns-error">
            <p class="text-sm font-semibold text-content">The campaigns could not be loaded.</p>
            <p class="text-sm text-muted">{{ err }}</p>
            <button (click)="reload()" class="mt-4 h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold">Try again</button>
          </div>
        } @else if (campaigns().length === 0) {
          <div class="rounded-xl border border-border bg-panel p-10 text-center" data-testid="campaigns-empty">
            <p class="text-sm font-semibold text-content">No campaigns yet.</p>
            <p class="text-sm text-muted mt-1">Write one with “New campaign”. Nothing is sent until you press Send.</p>
          </div>
        } @else {
          <div class="rounded-xl border border-border bg-panel overflow-x-auto" data-testid="campaigns-list">
            <table class="w-full text-sm">
              <thead class="bg-canvas text-[11px] uppercase text-faint">
                <tr>
                  <th class="text-left px-4 py-2.5">Campaign</th>
                  <th class="text-left px-4 py-2.5">Audience</th>
                  <th class="text-left px-4 py-2.5">Status</th>
                  <th class="text-right px-4 py-2.5">Sent</th>
                  <th class="text-right px-4 py-2.5">Opened</th>
                  <th class="text-right px-4 py-2.5">Unsubscribed</th>
                </tr>
              </thead>
              <tbody>
                @for (c of campaigns(); track c.id) {
                  <tr class="border-t border-border cursor-pointer hover:bg-canvas" (click)="open(c)" [attr.data-testid]="'campaign-' + c.id">
                    <td class="px-4 py-3">
                      <p class="font-medium text-content">{{ c.subject }}</p>
                      <p class="text-[12px] text-muted">{{ (c.sendStartedAt ?? c.updatedAt) | date: 'd MMM y, HH:mm' }}</p>
                    </td>
                    <td class="px-4 py-3 text-[13px] text-muted">{{ audienceLabel[c.audience] }}</td>
                    <td class="px-4 py-3"><span class="text-[11px] font-semibold px-2 py-0.5 rounded-full" [class]="statusClass(c.status)">{{ statusLabel[c.status] }}</span></td>
                    <td class="px-4 py-3 text-right tabular-nums">{{ c.status === 'DRAFT' ? '—' : c.counts.sent + ' / ' + c.counts.recipients }}</td>
                    <td class="px-4 py-3 text-right tabular-nums">{{ c.status === 'DRAFT' ? '—' : c.counts.opened }}</td>
                    <td class="px-4 py-3 text-right tabular-nums">{{ c.status === 'DRAFT' ? '—' : c.counts.unsubscribed }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="mt-3 text-[12px] text-faint">Opens are approximate: some mail apps block the tracking image, others open every email automatically.</p>
        }
      } @else {
        <!-- Editor / detail -->
        <header class="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <button (click)="back()" class="text-sm text-muted inline-flex items-center gap-1" data-testid="back"><os-icon name="arrow_back" [size]="16" /> All campaigns</button>
            <h1 class="text-2xl font-bold text-content mt-1">{{ current() ? (readOnly() ? current()!.subject : 'Edit campaign') : 'New campaign' }}</h1>
            @if (current(); as c) {
              <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full" [class]="statusClass(c.status)" data-testid="status">{{ statusLabel[c.status] }}</span>
            }
          </div>
        </header>

        @if (notice(); as n) { <p class="mb-4 rounded-xl bg-success-subtle px-4 py-3 text-sm text-content" data-testid="notice">{{ n }}</p> }
        @if (actionError(); as ae) { <p class="mb-4 rounded-xl bg-danger-subtle px-4 py-3 text-sm text-danger" role="alert" data-testid="action-error">{{ ae }}</p> }
        @if (needsEmail()) {
          <p class="mb-4 rounded-xl bg-warning-subtle px-4 py-3 text-sm text-content" role="alert" data-testid="needs-email">
            Test copies go to your own verified email address, and your account doesn’t have one yet.
            <a routerLink="/admin/settings" class="font-semibold text-accent underline">Add and verify it in Settings</a>, then send the test again.
          </p>
        }

        <div class="grid gap-5 lg:grid-cols-2">
          <form class="flex flex-col gap-4 rounded-xl border border-border bg-panel p-5" (ngSubmit)="save()" aria-label="Campaign">
            <fieldset class="flex flex-col gap-2" [disabled]="readOnly()">
              <legend class="text-[13px] font-semibold text-content mb-1">Audience</legend>
              <div class="inline-flex rounded-lg border border-border bg-canvas p-1 w-fit" role="radiogroup">
                @for (a of audiences; track a) {
                  <button type="button" role="radio" [attr.aria-checked]="draft().audience === a" (click)="setAudience(a)"
                          [attr.data-testid]="'audience-' + a" class="h-8 px-3 rounded-md text-[13px] font-semibold"
                          [class]="draft().audience === a ? 'bg-accent text-white' : 'text-muted'">{{ audienceLabel[a] }}</button>
                }
              </div>
              <p class="text-[12px] text-muted">{{ audienceHint[draft().audience] }}</p>
              @if (!readOnly()) {
                <p class="text-sm text-content" data-testid="audience-count">
                  @if (audienceCount() === null) { Counting… } @else { Reaches <strong>{{ audienceCount() }}</strong> {{ audienceCount() === 1 ? 'person' : 'people' }} now }
                </p>
              }
            </fieldset>

            <fieldset class="flex flex-col gap-4" [disabled]="readOnly()">
              <label class="flex flex-col gap-1 text-[13px] font-semibold text-content">Subject
                <input name="subject" [ngModel]="draft().subject" (ngModelChange)="patch({ subject: $event })" maxlength="150" required data-testid="f-subject"
                       class="h-10 px-3 rounded-lg border border-border bg-canvas text-sm font-normal" />
              </label>
              <label class="flex flex-col gap-1 text-[13px] font-semibold text-content">Preview line <span class="font-normal text-muted text-[12px]">Shown after the subject in most inboxes (optional)</span>
                <input name="preheader" [ngModel]="draft().preheader" (ngModelChange)="patch({ preheader: $event })" maxlength="150" data-testid="f-preheader"
                       class="h-10 px-3 rounded-lg border border-border bg-canvas text-sm font-normal" />
              </label>
              <label class="flex flex-col gap-1 text-[13px] font-semibold text-content">Heading
                <input name="heading" [ngModel]="draft().heading" (ngModelChange)="patch({ heading: $event })" maxlength="150" required data-testid="f-heading"
                       class="h-10 px-3 rounded-lg border border-border bg-canvas text-sm font-normal" />
              </label>
              <label class="flex flex-col gap-1 text-[13px] font-semibold text-content">Message <span class="font-normal text-muted text-[12px]">Plain text. Leave a blank line to start a new paragraph. Each email starts with “Hi &lt;first name&gt;,”.</span>
                <textarea name="body" [ngModel]="draft().body" (ngModelChange)="patch({ body: $event })" maxlength="5000" rows="9" required data-testid="f-body"
                          class="px-3 py-2 rounded-lg border border-border bg-canvas text-sm font-normal"></textarea>
                <span class="text-[11px] font-normal text-faint text-right">{{ draft().body.length }} / 5000</span>
              </label>
              <div class="grid gap-3 sm:grid-cols-[1fr_2fr]">
                <label class="flex flex-col gap-1 text-[13px] font-semibold text-content">Button text
                  <input name="ctaLabel" [ngModel]="draft().ctaLabel" (ngModelChange)="patch({ ctaLabel: $event })" maxlength="40" data-testid="f-cta-label"
                         class="h-10 px-3 rounded-lg border border-border bg-canvas text-sm font-normal" />
                </label>
                <label class="flex flex-col gap-1 text-[13px] font-semibold text-content">Button link <span class="font-normal text-muted text-[12px]">https:// only</span>
                  <input name="ctaUrl" [ngModel]="draft().ctaUrl" (ngModelChange)="patch({ ctaUrl: $event })" maxlength="500" placeholder="https://app.zurapo.com/" data-testid="f-cta-url"
                         class="h-10 px-3 rounded-lg border border-border bg-canvas text-sm font-normal" />
                </label>
              </div>
              @if (formError(); as fe) { <p class="text-sm text-danger" data-testid="form-error">{{ fe }}</p> }
            </fieldset>

            @if (!readOnly()) {
              <div class="flex flex-wrap gap-2 pt-1">
                <button type="submit" [disabled]="busy() || !dirty()" data-testid="save"
                        class="h-10 px-4 rounded-lg bg-accent text-white text-sm font-semibold disabled:opacity-50">{{ current() ? 'Save changes' : 'Save draft' }}</button>
                @if (current()) {
                  <button type="button" (click)="remove()" [disabled]="busy()" data-testid="delete"
                          class="h-10 px-4 rounded-lg border border-border text-sm font-semibold text-danger disabled:opacity-50">Delete draft</button>
                }
              </div>
            }
          </form>

          <div class="flex flex-col gap-4">
            <div class="rounded-xl border border-border bg-panel p-5 flex flex-col gap-3" data-testid="image-card">
              <p class="text-[13px] font-semibold text-content">Header image <span class="font-normal text-muted">(optional)</span></p>
              @if (current(); as c) {
                @if (c.imageUrl) {
                  <img [src]="c.imageUrl" [alt]="c.imageAlt ?? ''" class="w-full max-h-56 object-cover rounded-lg border border-border" data-testid="image-thumb" />
                } @else if (readOnly()) {
                  <p class="text-sm text-muted">No image.</p>
                }
                @if (!readOnly()) {
                  <label class="flex flex-col gap-1 text-[13px] font-semibold text-content">Image description
                    <span class="font-normal text-muted text-[12px]">Shown instead of the picture when a mail app hides images — e.g. “A bright twin room in Kothrud”.</span>
                    <input name="imageAlt" [ngModel]="imageAlt()" (ngModelChange)="imageAlt.set($event)" maxlength="150" data-testid="f-image-alt"
                           class="h-10 px-3 rounded-lg border border-border bg-canvas text-sm font-normal" />
                  </label>
                  <div class="flex flex-wrap items-center gap-2">
                    <label class="h-9 px-4 rounded-lg border border-border text-sm font-semibold text-content inline-flex items-center gap-2"
                           [class.opacity-50]="!canPickImage()" [class.cursor-pointer]="canPickImage()">
                      <os-icon name="image" [size]="18" /> {{ imageBusy() ? 'Uploading…' : (c.imageUrl ? 'Replace image' : 'Choose image') }}
                      <input type="file" accept="image/jpeg,image/png,image/gif" class="sr-only" [disabled]="!canPickImage()"
                             (change)="onImagePicked($event)" data-testid="f-image-file" />
                    </label>
                    @if (c.imageUrl && imageAlt().trim() !== (c.imageAlt ?? '')) {
                      <button type="button" (click)="saveImageAlt()" [disabled]="imageBusy() || imageAlt().trim().length < 3" data-testid="image-save-alt"
                              class="h-9 px-4 rounded-lg border border-border text-sm font-semibold text-content disabled:opacity-50">Save description</button>
                    }
                    @if (c.imageUrl) {
                      <button type="button" (click)="removeImage()" [disabled]="imageBusy()" data-testid="image-remove"
                              class="h-9 px-4 rounded-lg border border-border text-sm font-semibold text-danger disabled:opacity-50">Remove</button>
                    }
                  </div>
                  <p class="text-[12px] text-muted">JPEG, PNG or GIF. Wide photos work best; we resize to 1200px and keep it under 1 MB. Write the description first.</p>
                  @if (imageError(); as ie) { <p class="text-sm text-danger" role="alert" data-testid="image-error">{{ ie }}</p> }
                }
              } @else {
                <p class="text-sm text-muted" data-testid="image-save-first">Save the draft first, then add an image.</p>
              }
            </div>

            @if (current(); as c) {
              @if (c.status !== 'DRAFT') {
                <div class="rounded-xl border border-border bg-panel p-5" data-testid="progress">
                  <p class="text-[13px] font-semibold text-content mb-3">Results</p>
                  <div class="grid grid-cols-3 gap-3 text-center">
                    <div><p class="text-2xl font-bold text-content" data-testid="n-sent">{{ c.counts.sent }}</p><p class="text-[12px] text-muted">of {{ c.counts.recipients }} sent</p></div>
                    <div><p class="text-2xl font-bold text-content" data-testid="n-opened">{{ c.counts.opened }}</p><p class="text-[12px] text-muted">opened</p></div>
                    <div><p class="text-2xl font-bold text-content" data-testid="n-unsub">{{ c.counts.unsubscribed }}</p><p class="text-[12px] text-muted">unsubscribed</p></div>
                  </div>
                  @if (c.counts.skipped || c.counts.failed) {
                    <p class="mt-3 text-[12px] text-muted" data-testid="n-skipped">{{ c.counts.skipped }} skipped (opted out or unverified since) · {{ c.counts.failed }} failed</p>
                  }
                  @if (c.status === 'SENDING') {
                    <button (click)="cancel()" [disabled]="busy()" data-testid="cancel"
                            class="mt-4 h-9 px-4 rounded-lg border border-border text-sm font-semibold text-danger disabled:opacity-50">Stop sending</button>
                  }
                </div>
              }

              @if (c.status === 'DRAFT') {
                <div class="rounded-xl border border-border bg-panel p-5 flex flex-col gap-3">
                  <p class="text-[13px] font-semibold text-content">Check and send</p>
                  @if (dirty()) { <p class="text-[12px] text-warning" data-testid="unsaved">Save your changes first.</p> }
                  <div class="flex flex-wrap gap-2">
                    <button (click)="loadPreview()" [disabled]="busy() || dirty()" data-testid="preview-btn"
                            class="h-9 px-4 rounded-lg border border-border text-sm font-semibold text-content disabled:opacity-50">Preview</button>
                    <button (click)="sendTest()" [disabled]="busy() || dirty() || configured() === false" data-testid="test-btn"
                            class="h-9 px-4 rounded-lg border border-border text-sm font-semibold text-content disabled:opacity-50">Send me a test</button>
                    <button (click)="askSend()" [disabled]="busy() || dirty() || configured() === false" data-testid="send-btn"
                            class="h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold disabled:opacity-50">Send…</button>
                  </div>
                  @if (confirmCount() !== null) {
                    <div class="rounded-lg border border-warning/40 bg-warning-subtle p-4" data-testid="confirm-send">
                      @if (confirmCount() === 0) {
                        <p class="text-sm text-content">Nobody in this audience can receive marketing email yet.</p>
                        <button (click)="confirmCount.set(null)" class="mt-3 h-9 px-4 rounded-lg border border-border text-sm font-semibold">Close</button>
                      } @else {
                        <p class="text-sm text-content">Send “{{ c.subject }}” to <strong data-testid="confirm-count">{{ confirmCount() }}</strong> {{ confirmCount() === 1 ? 'person' : 'people' }}? This can’t be undone.</p>
                        <div class="mt-3 flex gap-2">
                          <button (click)="send()" [disabled]="busy()" data-testid="confirm-send-btn" class="h-9 px-4 rounded-lg bg-accent text-white text-sm font-semibold disabled:opacity-50">Send now</button>
                          <button (click)="confirmCount.set(null)" class="h-9 px-4 rounded-lg border border-border text-sm font-semibold">Not yet</button>
                        </div>
                      }
                    </div>
                  }
                </div>
              }
            }

            @if (previewHtml(); as html) {
              <div class="rounded-xl border border-border bg-panel overflow-hidden" data-testid="preview">
                <p class="px-4 py-2 text-[12px] text-muted border-b border-border">Preview — sample name “Asha”; links are not live here.</p>
                <!-- No allow-scripts: nothing in the e-mail can run. allow-same-origin only lets its images load
                     (an opaque-origin frame is refused images on some networks). -->
                <iframe title="Email preview" sandbox="allow-same-origin" class="w-full h-[640px] bg-white" [srcdoc]="html"></iframe>
              </div>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class EmailCampaignsComponent {
  private readonly svc = inject(CampaignsService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly http = inject(HttpClient);
  /** Overridable in tests (jsdom has no canvas). */
  prepare: (file: File) => Promise<Blob> = prepareEmailImage;

  protected readonly audiences: CampaignAudience[] = ['RESIDENT', 'OWNER'];
  protected readonly audienceLabel = AUDIENCE_LABEL;
  protected readonly audienceHint = AUDIENCE_HINT;
  protected readonly statusLabel = STATUS_LABEL;

  protected readonly view = signal<'list' | 'edit'>('list');
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly campaigns = signal<Campaign[]>([]);
  protected readonly configured = signal<boolean | null>(null);

  protected readonly current = signal<Campaign | null>(null);
  protected readonly draft = signal<CampaignInput>(blank());
  private readonly saved = signal<string>(JSON.stringify(cleanInput(blank())));
  protected readonly audienceCount = signal<number | null>(null);
  protected readonly confirmCount = signal<number | null>(null);
  protected readonly previewHtml = signal<SafeHtml | null>(null);
  protected readonly busy = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  /** "Send me a test" needs the admin's own verified address (Settings → Email address). */
  protected readonly needsEmail = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly imageAlt = signal('');
  protected readonly imageBusy = signal(false);
  protected readonly imageError = signal<string | null>(null);

  protected readonly readOnly = computed(() => !!this.current() && this.current()!.status !== 'DRAFT');
  protected readonly canPickImage = computed(() => !this.imageBusy() && this.imageAlt().trim().length >= 3);
  protected readonly dirty = computed(() => JSON.stringify(cleanInput(this.draft())) !== this.saved());

  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    void this.reload();
    inject(DestroyRef).onDestroy(() => this.stopPolling());
  }

  // ── list ──────────────────────────────────────────────────────────────
  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const r = await firstValueFrom(this.svc.list());
      this.campaigns.set(r.items);
      this.configured.set(r.configured);
    } catch (e) {
      this.error.set(apiErrorMessage(e));
    } finally {
      this.loading.set(false);
      this.syncPolling();
    }
  }

  /** Refresh quietly while something is sending (list) or the open campaign is. */
  private syncPolling(): void {
    const sending = this.view() === 'list' ? this.campaigns().some((c) => c.status === 'SENDING') : this.current()?.status === 'SENDING';
    if (sending && !this.timer) this.timer = setInterval(() => void this.poll(), POLL_MS);
    if (!sending) this.stopPolling();
  }
  private stopPolling(): void { if (this.timer) { clearInterval(this.timer); this.timer = null; } }
  private async poll(): Promise<void> {
    try {
      if (this.view() === 'list') this.campaigns.set((await firstValueFrom(this.svc.list())).items);
      else if (this.current()) this.current.set(await firstValueFrom(this.svc.get(this.current()!.id)));
    } catch { /* keep the last numbers */ }
    this.syncPolling();
  }

  protected statusClass(s: CampaignStatus): string {
    return {
      DRAFT: 'bg-canvas text-muted', SENDING: 'bg-info-subtle text-info', SENT: 'bg-success-subtle text-success', CANCELLED: 'bg-warning-subtle text-warning',
    }[s];
  }

  // ── editor ────────────────────────────────────────────────────────────
  private enter(c: Campaign | null): void {
    this.stopPolling();
    this.current.set(c);
    const d = c ? inputOf(c) : blank();
    this.draft.set(d);
    this.saved.set(JSON.stringify(cleanInput(d)));
    this.previewHtml.set(null);
    this.confirmCount.set(null);
    this.notice.set(null);
    this.actionError.set(null);
    this.formError.set(null);
    this.imageAlt.set(c?.imageAlt ?? '');
    this.imageError.set(null);
    this.view.set('edit');
    if (!c || c.status === 'DRAFT') void this.countAudience();
    this.syncPolling();
  }
  protected openNew(): void { this.enter(null); }
  protected open(c: Campaign): void { this.enter(c); }
  protected back(): void { this.stopPolling(); this.view.set('list'); this.current.set(null); void this.reload(); }

  protected patch(p: Partial<CampaignInput>): void { this.draft.update((d) => ({ ...d, ...p })); this.previewHtml.set(null); this.confirmCount.set(null); }
  protected setAudience(a: CampaignAudience): void {
    if (this.readOnly() || this.draft().audience === a) return;
    this.patch({ audience: a });
    void this.countAudience();
  }
  private async countAudience(): Promise<void> {
    this.audienceCount.set(null);
    const a = this.draft().audience;
    try {
      const r = await firstValueFrom(this.svc.audienceCount(a));
      if (this.draft().audience === a) this.audienceCount.set(r.count);
    } catch { /* the Send step counts again */ }
  }

  /** The same rules as the backend, so most mistakes are caught before a round-trip. */
  private validate(d: CampaignInput): string | null {
    if (d.subject.length < 3) return 'Write a subject (at least 3 characters).';
    if (d.heading.length < 3) return 'Write a heading (at least 3 characters).';
    if (d.body.length < 10) return 'Write a message (at least 10 characters).';
    if (!!d.ctaLabel !== !!d.ctaUrl) return 'A button needs both its text and its link — or leave both empty.';
    if (d.ctaUrl && !/^https:\/\/[^\s]+$/i.test(d.ctaUrl)) return 'The button link must start with https://.';
    return null;
  }

  protected async save(): Promise<void> {
    const body = cleanInput(this.draft());
    const invalid = this.validate(body);
    this.formError.set(invalid);
    if (invalid) return;
    await this.act(async () => {
      const c = this.current()
        ? await firstValueFrom(this.svc.update(this.current()!.id, body))
        : await firstValueFrom(this.svc.create(body));
      this.current.set(c);
      this.draft.set(inputOf(c));
      this.saved.set(JSON.stringify(cleanInput(inputOf(c))));
      this.notice.set('Draft saved.');
    });
  }

  protected async remove(): Promise<void> {
    const c = this.current();
    if (!c || !confirm('Delete this draft? This can’t be undone.')) return;
    await this.act(async () => { await firstValueFrom(this.svc.remove(c.id)); this.back(); });
  }

  // ── header image ──────────────────────────────────────────────────────
  protected async onImagePicked(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const c = this.current();
    if (!file || !c) return;
    const alt = this.imageAlt().trim();
    if (alt.length < 3) { this.imageError.set('Write the image description first.'); return; }
    this.imageBusy.set(true);
    this.imageError.set(null);
    try {
      let blob: Blob;
      try { blob = await this.prepare(file); } catch (e) { this.imageError.set((e as Error).message); return; }
      const up = await firstValueFrom(this.svc.imageUploadUrl(c.id, blob.type, blob.size));
      // Straight to storage (absolute URL: no bearer token is attached).
      await firstValueFrom(this.http.put(up.uploadUrl, blob, { headers: { 'Content-Type': blob.type } }));
      this.current.set(await firstValueFrom(this.svc.setImage(c.id, up.key, alt)));
      this.previewHtml.set(null);
    } catch (e) {
      this.imageError.set(apiErrorMessage(e, 'The image could not be uploaded. Try again.'));
    } finally {
      this.imageBusy.set(false);
    }
  }

  protected async saveImageAlt(): Promise<void> {
    const c = this.current();
    if (!c?.imageUrl) return;
    const key = new URL(c.imageUrl).pathname.split('/').slice(-4).join('/'); // email/campaign/<id>/<file>
    this.imageBusy.set(true);
    this.imageError.set(null);
    try {
      this.current.set(await firstValueFrom(this.svc.setImage(c.id, key, this.imageAlt().trim())));
      this.previewHtml.set(null);
    } catch (e) { this.imageError.set(apiErrorMessage(e)); } finally { this.imageBusy.set(false); }
  }

  protected async removeImage(): Promise<void> {
    const c = this.current();
    if (!c) return;
    this.imageBusy.set(true);
    this.imageError.set(null);
    try {
      this.current.set(await firstValueFrom(this.svc.removeImage(c.id)));
      this.previewHtml.set(null);
    } catch (e) { this.imageError.set(apiErrorMessage(e)); } finally { this.imageBusy.set(false); }
  }

  protected async loadPreview(): Promise<void> {
    const c = this.current();
    if (!c) return;
    await this.act(async () => {
      const p = await firstValueFrom(this.svc.preview(c.id));
      // Server-rendered with every user value escaped; shown in a sandboxed frame that may not run scripts.
      this.previewHtml.set(this.sanitizer.bypassSecurityTrustHtml(p.html));
    });
  }

  protected async sendTest(): Promise<void> {
    const c = this.current();
    if (!c) return;
    this.needsEmail.set(false);
    await this.act(async () => {
      try {
        await firstValueFrom(this.svc.sendTest(c.id));
      } catch (e) {
        if (apiErrorCode(e).code === 'ADMIN_EMAIL_NOT_VERIFIED') { this.needsEmail.set(true); return; }
        throw e;
      }
      this.notice.set('Test sent to your own email address. Check your inbox (and spam).');
    });
  }

  protected async askSend(): Promise<void> {
    const c = this.current();
    if (!c) return;
    await this.act(async () => {
      const r = await firstValueFrom(this.svc.audienceCount(c.audience));
      this.audienceCount.set(r.count);
      this.confirmCount.set(r.count);
    });
  }

  protected async send(): Promise<void> {
    const c = this.current();
    const n = this.confirmCount();
    if (!c || n === null) return;
    this.busy.set(true);
    this.actionError.set(null);
    try {
      const sent = await firstValueFrom(this.svc.send(c.id, n));
      this.current.set(sent);
      this.confirmCount.set(null);
      this.notice.set(`Sending to ${n} ${n === 1 ? 'person' : 'people'}. You can leave this page — it keeps going.`);
      this.syncPolling();
    } catch (e) {
      const { code, details } = apiErrorCode(e);
      if (code === 'AUDIENCE_CHANGED' && typeof details?.['audienceCount'] === 'number') {
        const now = details['audienceCount'] as number;
        this.confirmCount.set(now);
        this.audienceCount.set(now);
        this.actionError.set(`The audience changed to ${now} while you were deciding. Check the number and confirm again.`);
      } else {
        this.actionError.set(apiErrorMessage(e));
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected async cancel(): Promise<void> {
    const c = this.current();
    if (!c || !confirm('Stop sending? People who haven’t been emailed yet won’t get it.')) return;
    await this.act(async () => {
      this.current.set(await firstValueFrom(this.svc.cancel(c.id)));
      this.notice.set('Stopped. Nobody else will get this email.');
      this.syncPolling();
    });
  }

  private async act(fn: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.actionError.set(null);
    this.notice.set(null);
    try { await fn(); } catch (e) { this.actionError.set(apiErrorMessage(e)); } finally { this.busy.set(false); }
  }
}
