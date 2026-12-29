// Real and fake services implement these same interfaces.

export interface AiRequest {
  model: string;
  system: string;
  /** Untrusted website text goes here, never in `system`. */
  user: string;
  /**
   * JSON Schema the answer should follow. A real provider removes keywords its service does not
   * support, such as lengths and patterns, so the prompt must state those limits too. The caller
   * always validates the answer.
   */
  jsonSchema: Record<string, unknown>;
  maxOutputTokens: number;
  signal?: AbortSignal;
}

export interface AiResponse {
  text: string;
  /** The model that answered, as reported by the service. */
  model: string;
  stopReason: 'complete' | 'max-tokens' | 'refused';
  usage: { inputTokens: number; outputTokens: number };
}

/** Rejects on network and service errors. Never retries: the caller decides that. */
export interface AiProvider {
  generate(request: AiRequest): Promise<AiResponse>;
}

/** Saved for every AI call, including failed ones. */
export interface AiCallRecord {
  /** 1 for the first try, 2 for the retry. */
  attempt: 1 | 2;
  result: 'ok' | 'invalid-output' | 'refused' | 'error';
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** Millionths of a US dollar, rounded up, so small costs add up exactly. */
  costMicros: number;
  durationMs: number;
}

export interface CheckoutRequest {
  /** Launch is tied to one game, Pro to the account. */
  purchase: { plan: 'launch'; gameId: string } | { plan: 'pro' };
  accountId: string;
  email: string;
  successUrl: string;
  cancelUrl: string;
}

interface PaymentEventBase {
  /** Unique per event. Save it to ignore repeated deliveries. */
  id: string;
  /** Unix milliseconds. Events can arrive out of order. */
  occurredAt: number;
  accountId: string;
  /** Payment id for Launch, subscription id for Pro. */
  reference: string;
}

export type PaymentEvent = PaymentEventBase &
  (
    | { type: 'launch.paid'; gameId: string }
    /** Refund or lost dispute. */
    | { type: 'launch.refunded'; gameId: string }
    | { type: 'pro.active'; customerId: string; paidUntil: number }
    | { type: 'pro.payment-failed' }
    /** Refund or lost dispute: Pro ends now. */
    | { type: 'pro.refunded' }
    /** Pro stays on until `endsAt`. */
    | { type: 'pro.canceled'; endsAt: number }
  );

export interface PaymentProvider {
  createCheckout(request: CheckoutRequest): Promise<{ url: string }>;
  /** A page where the customer can cancel or change their card. */
  createPortal(customerId: string, returnUrl: string): Promise<{ url: string }>;
  /**
   * Checks the signature on the raw body, then reads the event. Returns null for event types we
   * don't use. Throws `InvalidWebhookError` when the signature is wrong or too old.
   */
  readWebhook(rawBody: string, headers: Headers): Promise<PaymentEvent | null>;
}

export class InvalidWebhookError extends Error {
  override name = 'InvalidWebhookError';
}

export interface EmailMessage {
  kind: 'magic-link' | 'verify-player-email' | 'prize-code' | 'removal-request' | 'receipt';
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Adds List-Unsubscribe headers. */
  unsubscribeUrl?: string;
  /** Stops doubles on quick retries. Services forget keys after about a day. */
  idempotencyKey: string;
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<{ id: string }>;
}
