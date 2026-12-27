import { inspect } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { databaseUrl } from "../../db/client.js";

describe("databaseUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("adds the timeouts to the configured URL", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://user:pw@localhost:5432/db");
    const url = new URL(databaseUrl()!);
    expect(url.searchParams.get("socket_timeout")).toBe("15");
  });

  it("refuses a malformed URL without repeating it, since it holds the password", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://user:s3cret@host:notaport/db");
    let thrown: unknown;
    try {
      databaseUrl();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    // Everything Node would print of an uncaught error, its properties and cause included.
    expect(inspect(thrown)).not.toContain("s3cret");
    expect(inspect(thrown)).toContain("DATABASE_URL");
  });
});
