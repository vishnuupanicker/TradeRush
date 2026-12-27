import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { Router } from "express";
import type { TokenClaims } from "@trade-rush/shared";
import type { Trade } from "../../domain/engine/types.js";
import { HISTORY_RATE_MAX, HISTORY_RATE_WINDOW_MS } from "../../config/constants.js";
import { RateLimiter } from "../../domain/engine/rateLimiter.js";
import { requireToken } from "../bearer.js";

const compress = promisify(gzip);

/** One company's trade history, oldest first: what the chart needs beyond the socket's recent trades. */
export function tradeRoutes(deps: {
  verifyToken: (token: string) => TokenClaims;
  listTrades: (stockId: string) => Promise<Trade[]>;
}): Router {
  const router = Router();
  const limiter = new RateLimiter(HISTORY_RATE_MAX, HISTORY_RATE_WINDOW_MS);
  // Requests that arrive while a company is being read share that read. Nothing is kept afterwards.
  const reading = new Map<string, Promise<Trade[]>>();
  const read = (stockId: string): Promise<Trade[]> => {
    let trades = reading.get(stockId);
    if (!trades) {
      trades = deps.listTrades(stockId).finally(() => reading.delete(stockId));
      reading.set(stockId, trades);
    }
    return trades;
  };
  router.get("/:stockId", requireToken(deps.verifyToken), (req, res, next) => {
    const { entityId, teamName } = res.locals.claims as TokenClaims;
    if (!limiter.tryTake(entityId ?? `organizer:${teamName}`, Date.now())) {
      res.status(429).json({ error: "Too many history requests. Wait a few seconds." });
      return;
    }
    read(req.params.stockId!)
      .then(async (trades) => {
        res.vary("Accept-Encoding");
        if (!req.acceptsEncodings("gzip")) return res.json(trades);
        // Over a megabyte for a busy company late in the event, and about a fifth of that compressed.
        const body = await compress(JSON.stringify(trades));
        res.set("Content-Encoding", "gzip").type("json").send(body);
      })
      .catch(next);
  });
  return router;
}
