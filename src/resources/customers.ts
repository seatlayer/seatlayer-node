import type { HttpClient } from '../http.js';

export interface CreateCustomerHandoffParams {
  /** The customer's confirmed email address. */
  email: string;
  /** Their name, kept for a new customer or one with no name yet. */
  name?: string;
  /** Your own id for the person, up to 64 characters. */
  memberId?: string;
  /** Page of the ticket site to land on. Defaults to `/`. */
  returnPath?: string;
  /** Which of your ticket-site addresses to use. Defaults to your own domain. */
  host?: string;
}

export interface CustomerHandoff {
  /** Send the customer here. It works once, for 60 seconds. */
  url: string;
  expiresAt: number;
  [key: string]: unknown;
}

/** Names the customer: send one of the two. */
export interface RevokeCustomerHandoffsParams {
  /** Your own id for the person. */
  memberId?: string;
  /** The customer's email address. */
  email?: string;
}

export interface CustomerHandoffRevocation {
  revoked: {
    /** Signed-in sessions ended. */
    sessions: number;
    /** Unused links that no longer work. */
    links: number;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/** Sign customers in to your ticket site from your own website, and out again. */
export class Customers {
  #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  /**
   * Make a one-use link that signs a customer in to your ticket site. Send only an email address
   * your own site has confirmed. The link works once, for 60 seconds. Sent once.
   */
  createCustomerHandoff(params: CreateCustomerHandoffParams): Promise<CustomerHandoff> {
    return this.#http.post('/v1/customer-handoffs', { body: params });
  }

  /**
   * Sign a customer out of your ticket site and end their unused links. Name the customer by
   * `memberId` or by `email`. Sent once.
   */
  revokeCustomerHandoffs(params: RevokeCustomerHandoffsParams): Promise<CustomerHandoffRevocation> {
    return this.#http.post('/v1/customer-handoffs/revoke', { body: params });
  }
}
