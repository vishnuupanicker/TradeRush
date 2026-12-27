import { FEED_BODY_MAX, FEED_HEADLINE_MAX } from "@trade-rush/shared";

/** A refusal the organizer caused. Only these messages are sent back to them. */
export class FeedRejected extends Error {
  override name = "FeedRejected";
}

const REQUEST_ID_MAX = 64;
/** What a UUID and a hand-written id need. An id is saved to the database, so nothing else gets through. */
const REQUEST_ID_SHAPE = new RegExp(`^[A-Za-z0-9_-]{1,${REQUEST_ID_MAX}}$`);

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The id the organizer's tool made for this request, so a retry is recognised. */
export function parseRequestId(payload: unknown): string {
  if (!isRecord(payload)) throw new FeedRejected("Malformed request.");
  const { requestId } = payload;
  if (typeof requestId !== "string" || !REQUEST_ID_SHAPE.test(requestId)) {
    throw new FeedRejected(`A request id of 1 to ${REQUEST_ID_MAX} letters, digits, hyphens or underscores is required.`);
  }
  return requestId;
}

/** Undefined stays absent; anything else must be a company this server lists. */
export function parseStockId(value: unknown, stockIds: ReadonlySet<string>): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !stockIds.has(value)) throw new FeedRejected("No such company.");
  return value;
}

function text(value: unknown, max: number, message: string): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  // The database stores neither a NUL nor half of a surrogate pair.
  if (trimmed.length < 1 || trimmed.length > max || trimmed.includes("\u0000") || /\p{Cs}/u.test(trimmed)) {
    throw new FeedRejected(message);
  }
  return trimmed;
}

/** A news item or rumour as the organizer sent it, checked and trimmed. Plain text, kept as typed. */
export function parsePost(
  payload: unknown,
  stockIds: ReadonlySet<string>,
): { requestId: string; stockId?: string; headline: string; body?: string } {
  const requestId = parseRequestId(payload);
  const { stockId, headline, body } = payload as Record<string, unknown>;
  const company = parseStockId(stockId, stockIds);
  return {
    requestId,
    ...(company === undefined ? {} : { stockId: company }),
    headline: text(headline, FEED_HEADLINE_MAX, `Write a headline of 1 to ${FEED_HEADLINE_MAX} characters.`),
    ...(body === undefined
      ? {}
      : { body: text(body, FEED_BODY_MAX, `Leave the body out, or write 1 to ${FEED_BODY_MAX} characters.`) }),
  };
}
