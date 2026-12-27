import { Prisma } from "@prisma/client";

/**
 * Whether the database refused the values themselves (SQLSTATE class 22, "data exception"), so the
 * same write can never succeed. Anything else may pass on a later try.
 */
export function isDataError(error: unknown): boolean {
  // A raw statement reports the database's code; a model write only quotes it in its message.
  if (error instanceof Prisma.PrismaClientKnownRequestError) return String(error.meta?.code).startsWith("22");
  return error instanceof Prisma.PrismaClientUnknownRequestError && /code: "22[0-9A-Z]{3}"/.test(error.message);
}
