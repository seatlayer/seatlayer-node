import type { HttpClient } from '../http.js';
import type { Chart, ChartMeta } from '../types.js';

export interface ChartListOptions {
  workspaceId?: string;
  externalRef?: string;
  archived?: boolean;
  /** Page size. Clamped server-side; asking for more is not an error. */
  limit?: number;
  cursor?: string;
}

export interface ChartPage {
  charts: ChartMeta[];
  /** Absent once the list is exhausted. */
  nextCursor?: string;
}

export interface ChartUpdateResult {
  meta: ChartMeta;
  /** What stops the draft from being published, as codes. */
  publishBlockers?: { count: number; codes: string[] };
}

/** An event that is still on an older version of a published chart. */
export interface ChartLinkedEvent {
  key: string;
  name: string;
  startsAt: number | null;
  booked: number;
  held: number;
  blocked: number;
  /** `reviewed`: the event has bookings, holds or blocks that `events.updateChart` keeps. */
  updatePath: 'safe' | 'reviewed';
  /** Why the event cannot take the new version. */
  reason?: 'configuration_bound' | 'group_locked' | 'season_locked';
  season?: { key: string; name: string };
}

export interface ChartPublishResult {
  meta: ChartMeta;
  refreshedEvents: number;
  eventsNeedingManualUpdate: number;
  manualUpdates: Array<{ key: string; name: string }>;
  pricingReviews: Array<{
    key: string; name: string; held: number; booked: number; revision: number; chartPriceSha: string;
  }>;
  /** Every event still on an older version. Move one with `events.updateChart`. */
  linkedEvents?: ChartLinkedEvent[];
}

export interface CopyChartParams {
  name?: string;
  /** `null` explicitly clears the source chart's external reference. */
  externalRef?: string | null;
  workspaceId?: string;
  /**
   * Kept inline for compatibility with the original `copy(id, { idempotencyKey })`
   * signature. New code may pass it in the third argument instead.
   */
  idempotencyKey?: string;
}

export interface CopyChartOptions {
  idempotencyKey?: string;
}

export interface CreatePanoramaManifestJobParams {
  /** The manifest itself, up to 2 MiB. */
  text: string;
  /** `csv` or `json`. */
  format: 'csv' | 'json';
  /** `updatedAt` of the chart draft the manifest was made for. */
  expectedUpdatedAt: number;
}

export interface PanoramaManifestJob {
  id: string;
  chartId: string;
  expectedUpdatedAt: number;
  format: 'csv' | 'json';
  state: 'queued' | 'processing' | 'ready' | 'applied' | 'failed' | 'cancelled';
  progress: { rows: number; ready: number; failed: number; [key: string]: unknown };
  attempts: number;
  createdAt: number;
  updatedAt: number;
  appliedUpdatedAt: number | null;
  [key: string]: unknown;
}

export interface PanoramaManifestJobStarted {
  job: PanoramaManifestJob;
  /** The same manifest was already sent for this draft: this is that job. */
  deduplicated: boolean;
  [key: string]: unknown;
}

interface ChartMetadataFields {
  name?: string;
  /** How many problems your own check found; kept with the chart. */
  issues?: number;
  externalRef?: string | null;
}

/** A new document with its concurrency token, or metadata alone. */
export type UpdateChartParams =
  | (ChartMetadataFields & { doc: Record<string, unknown>; expectedUpdatedAt: number })
  | (ChartMetadataFields & { doc?: undefined; expectedUpdatedAt?: undefined });

export interface PanoramaManifestJobDetail {
  job: PanoramaManifestJob;
  rows: Array<{
    rowNumber: number;
    scope: 'venue' | 'floor' | 'section' | 'row' | 'seat';
    key: string;
    state: 'pending' | 'processing' | 'ready' | 'failed';
    error: { code: string; message: string | null; [key: string]: unknown } | null;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

/**
 * Charts are the seat-map definitions events are created from.
 *
 * If your organisers draw their own venues in the embedded Designer, you still
 * need this: `createDesignerSession` requires a chartId that must already
 * exist, so the usual platform flow is copy a template here, then hand the
 * organiser a Designer session for it.
 */
export class Charts {
  #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  /**
   * One page of charts. Pass `cursor` from the previous page's `nextCursor`;
   * its absence means the list is exhausted.
   */
  list(options: ChartListOptions = {}): Promise<ChartPage> {
    return this.#http.get('/v1/charts', {
      query: {
        workspaceId: options.workspaceId,
        externalRef: options.externalRef,
        limit: options.limit,
        cursor: options.cursor,
        ...(options.archived ? { archived: '1' } : {}),
      },
    });
  }

  /**
   * Every chart, paging transparently.
   *
   * An async iterator rather than an array: the whole point of paginating was
   * to stop loading an unbounded list into memory, and returning `ChartMeta[]`
   * would hand that problem straight back to the caller.
   *
   *   for await (const chart of seatlayer.charts.listAll()) { … }
   */
  async *listAll(options: Omit<ChartListOptions, 'cursor'> = {}): AsyncGenerator<ChartMeta> {
    let cursor: string | undefined;
    do {
      const page = await this.list({ ...options, cursor });
      for (const chart of page.charts) yield chart;
      cursor = page.nextCursor;
    } while (cursor);
  }

  create(params: {
    name: string;
    doc?: Record<string, unknown>;
    externalRef?: string;
    workspaceId?: string;
  }, options: { idempotencyKey?: string } = {}): Promise<{ meta: ChartMeta }> {
    return this.#http.postWithHeaderReplay('/v1/charts', {
      body: params,
      idempotencyKey: options.idempotencyKey,
    });
  }

  retrieve(chartId: string): Promise<Chart> {
    return this.#http.get(`/v1/charts/${encodeURIComponent(chartId)}`);
  }

  /**
   * Replace a chart document, or change only its name, issue count or external reference.
   *
   * With a `doc`, `expectedUpdatedAt` is required by the API for optimistic concurrency and
   * is not optional here either: without it two concurrent writers silently
   * overwrite each other, and a seat map is exactly the kind of document where
   * that loses work. Read it from `retrieve()` immediately before writing.
   *
   * The Designer is the authoring surface. Reach for this for bulk programmatic
   * edits and migrations, not for drawing.
   */
  update(chartId: string, params: UpdateChartParams): Promise<ChartUpdateResult> {
    return this.#http.put(`/v1/charts/${encodeURIComponent(chartId)}`, { body: params });
  }

  delete(chartId: string): Promise<{
    ok: true;
    cleanup: { referenceObjectsDeleted: number };
  }> {
    return this.#http.delete(`/v1/charts/${encodeURIComponent(chartId)}`);
  }

  /** Copy a chart — the usual way to provision a venue from a template. */
  copy(
    chartId: string,
    params: CopyChartParams = {},
    options: CopyChartOptions = {},
  ): Promise<{ meta: ChartMeta }> {
    const { idempotencyKey: inlineIdempotencyKey, ...overrides } = params;
    const body = Object.keys(overrides).length ? overrides : undefined;
    return this.#http.postWithHeaderReplay(`/v1/charts/${encodeURIComponent(chartId)}/duplicate`, {
      body,
      idempotencyKey: options.idempotencyKey ?? inlineIdempotencyKey,
    });
  }

  archive(chartId: string): Promise<{ meta: ChartMeta }> {
    return this.#http.post(`/v1/charts/${encodeURIComponent(chartId)}/archive`);
  }

  unarchive(chartId: string): Promise<{ meta: ChartMeta }> {
    return this.#http.post(`/v1/charts/${encodeURIComponent(chartId)}/unarchive`);
  }

  /** Publish the draft. An event can only be created from a published chart. */
  publish(chartId: string): Promise<ChartPublishResult> {
    return this.#http.post(`/v1/charts/${encodeURIComponent(chartId)}/publish`);
  }

  /**
   * Start a job that adds seat-view panoramas to a chart draft from a CSV or JSON manifest. Sending
   * the same manifest again for the same draft answers the job that is already there. Sent once.
   */
  createPanoramaManifestJob(
    chartId: string,
    params: CreatePanoramaManifestJobParams,
  ): Promise<PanoramaManifestJobStarted> {
    return this.#http.post(`/v1/charts/${encodeURIComponent(chartId)}/panorama-manifests`, { body: params });
  }

  /** Read a panorama manifest job's state and rows. */
  retrievePanoramaManifestJob(chartId: string, jobId: string): Promise<PanoramaManifestJobDetail> {
    return this.#http.get(
      `/v1/charts/${encodeURIComponent(chartId)}/panorama-manifests/${encodeURIComponent(jobId)}`,
    );
  }
}
