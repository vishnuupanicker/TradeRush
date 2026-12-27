import type { Request, RequestHandler, Response } from "express";
import { RateLimiter } from "../domain/engine/rateLimiter.js";
import { AuthError, parseName } from "../services/authService.js";

/** Wrong PINs allowed in each window: per team from one address (or per organizer address)... */
export const LOGIN_FAILURES_MAX = 5;
/** ...and per team from all addresses together, so one address alone cannot use up a team's allowance. */
export const LOGIN_TEAM_FAILURES_MAX = 20;
export const LOGIN_FAILURES_WINDOW_MS = 60_000;
export const TOO_MANY_LOGINS = "Too many wrong attempts. Wait a minute and try again.";

/** Who a failed attempt counts against: the team named, so one venue address never locks out the room. */
export type GuardKey = (req: Request) => string;

export const teamKey: GuardKey = (req) => {
  try {
    return `team:${parseName((req.body as { teamName?: unknown } | undefined)?.teamName).teamCode}`;
  } catch {
    return "team:-";
  }
};

/** The same team as `teamKey`, counted for this caller's address alone. */
export const teamAddressKey: GuardKey = (req) => `${teamKey(req)}@${req.ip ?? "-"}`;

/** The organizer passphrase is guessed per address, so a guesser cannot lock the real organizer out from elsewhere. */
export const organizerKey: GuardKey = (req) => `organizer:${req.ip ?? "-"}`;

/**
 * Refuses with 429 once any of the limits has had too many wrong-PIN answers (a 401) in the window.
 * An attempt is counted as it arrives, before its PIN is hashed, so attempts sent together cannot
 * all pass; `settle` gives it back unless the answer was a 401. A malformed request or a taken name
 * is not a guess.
 */
export function loginGuard(
  limits: { key: GuardKey; max: number }[],
  now: () => number = Date.now,
): { check: RequestHandler; settle: (res: Response, error?: unknown) => void } {
  const counters = limits.map(({ key, max }) => ({ key, limiter: new RateLimiter(max, LOGIN_FAILURES_WINDOW_MS) }));
  const check: RequestHandler = (req, res, next) => {
    const at = now();
    if (counters.some(({ key, limiter }) => limiter.isFull(key(req), at))) {
      res.setHeader("Retry-After", String(Math.ceil(LOGIN_FAILURES_WINDOW_MS / 1000)));
      res.status(429).json({ error: TOO_MANY_LOGINS });
      return;
    }
    res.locals.giveBack = counters.map(({ key, limiter }) => {
      const counted = key(req);
      limiter.record(counted, at);
      return () => limiter.release(counted, at);
    });
    next();
  };
  /** Call once a checked request has been answered, with the error if it failed. */
  const settle = (res: Response, error?: unknown): void => {
    if (error instanceof AuthError && error.status === 401) return;
    (res.locals.giveBack as (() => void)[] | undefined)?.forEach((giveBack) => giveBack());
  };
  return { check, settle };
}
