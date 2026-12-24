import type { HttpClient } from '../http.js';
import type { Webhook, WebhookDelivery, WebhookEventName } from '../types.js';

export interface WebhookReplayResult {
  ok: true;
  deliveryId: string;
  /** The HTTP status your endpoint answered. */
  status: number;
  delivered: boolean;
  [key: string]: unknown;
}

/** What your address answered to a test delivery. */
export interface WebhookTestResult {
  /** The HTTP status your address answered. */
  status: number;
  ok: boolean;
  event: string;
  responseBody?: string | null;
  errorMessage?: string;
  [key: string]: unknown;
}

export class Webhooks {
  #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  list(): Promise<{ subs: Webhook[] }> {
    return this.#http.get('/v1/webhooks');
  }

  create(
    params: { url: string; events: Array<WebhookEventName | (string & {})> },
  ): Promise<{ sub: Webhook; secret: string; test?: WebhookTestResult }> {
    return this.#http.post('/v1/webhooks', { body: params });
  }

  update(
    webhookId: string,
    params: Partial<{
      url: string; events: Array<WebhookEventName | (string & {})>; disabled: boolean;
    }>,
  ): Promise<{ sub: Webhook; test?: WebhookTestResult }> {
    return this.#http.patch(`/v1/webhooks/${encodeURIComponent(webhookId)}`, { body: params });
  }

  delete(webhookId: string): Promise<{ ok: true }> {
    return this.#http.delete(`/v1/webhooks/${encodeURIComponent(webhookId)}`);
  }

  /**
   * Send a test delivery and read what your address answered. A webhook that waits for its first
   * test, or that SeatLayer paused after too many failures, turns on when the test works. Sent once.
   *
   * This is `verifyWebhook` in the API reference. The function `verifyWebhook` checks a delivery's
   * signature.
   */
  sendTest(webhookId: string): Promise<{ sub: Webhook; test: WebhookTestResult }> {
    return this.#http.post(`/v1/webhooks/${encodeURIComponent(webhookId)}/verify`);
  }

  /** Replacement secret is returned once; subscription identity/history remain unchanged. */
  rotateSecret(webhookId: string): Promise<{ sub: Webhook; secret: string }> {
    return this.#http.post(`/v1/webhooks/${encodeURIComponent(webhookId)}/rotate-secret`, { body: {} });
  }

  listDeliveries(webhookId: string, options: {
    limit?: number;
    status?: 'ok' | 'failed';
    before?: number;
  } = {}): Promise<{ deliveries: WebhookDelivery[]; nextBefore?: number }> {
    return this.#http.get(`/v1/webhooks/${encodeURIComponent(webhookId)}/deliveries`, {
      query: options,
    });
  }

  /** Send one stored delivery again, to its own webhook only. Sent once. */
  replayDelivery(webhookId: string, deliveryId: string): Promise<WebhookReplayResult> {
    return this.#http.post(
      `/v1/webhooks/${encodeURIComponent(webhookId)}/deliveries/${encodeURIComponent(deliveryId)}/retry`,
    );
  }
}
