import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { prisma } from "../../db/client.js";
import { isDataError } from "../../db/dataError.js";
import * as feedRepo from "../../db/repositories/feedRepo.js";
import { WriteQueue } from "../../services/writeQueue.js";
import { NETWORK_TIMEOUT_MS } from "../fixtures.js";

const failureOf = (attempt: Promise<unknown>) => attempt.then(() => undefined, (error: unknown) => error);

describe("isDataError", { timeout: NETWORK_TIMEOUT_MS }, () => {
  afterAll(() => prisma.$disconnect());

  it("knows a value the database can never store, from a raw statement and from a model write", async () => {
    const raw = await failureOf(prisma.$queryRaw`SELECT ${JSON.stringify({ a: "\u0000" })}::jsonb`);
    const model = await failureOf(
      prisma.eventLog.create({ data: { id: `TEST-${randomUUID()}`, type: "news", payload: { a: "\u0000" } } }),
    );
    expect(isDataError(raw)).toBe(true);
    expect(isDataError(model)).toBe(true);
  });

  it("lets the save queue get past such a write and save the one behind it", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ids = [`TEST-${randomUUID()}`, `TEST-${randomUUID()}`];
    const news = (id: string, headline: string) =>
      ({ item: { id, type: "news", headline, postedAt: Date.now() }, credits: [] }) as feedRepo.FeedWrite;
    const queue = new WriteQueue(feedRepo.saveFeed, undefined, isDataError);
    queue.push(news(ids[0]!, "a\u0000"));
    queue.push(news(ids[1]!, "b"));
    await queue.flush();

    const saved = await prisma.eventLog.findMany({ where: { id: { in: ids } } });
    expect(saved.map((row) => row.id)).toEqual([ids[1]]);
    await prisma.eventLog.deleteMany({ where: { id: { in: ids } } });
    errors.mockRestore();
  });

  it("leaves a failure worth retrying alone", async () => {
    const missing = await failureOf(prisma.$queryRaw`SELECT * FROM "NoSuchTable"`);
    expect(missing).toBeDefined();
    expect(isDataError(missing)).toBe(false);
    expect(isDataError(new Error("No answer within 10000ms"))).toBe(false);
    expect(isDataError(undefined)).toBe(false);
  });
});
