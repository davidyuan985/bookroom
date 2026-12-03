import { PrismaClient, type Prisma } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { existsSync } from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { BoundedQueue } from "./write-queue";

if (existsSync(".env")) process.loadEnvFile(".env");

function runtime() {
  const url = process.env.DATABASE_URL;
  // Fail rather than opening an empty SQLite database while old PostgreSQL config is still present.
  if (!url?.startsWith("file:"))
    throw new Error(
      "SQLite DATABASE_URL is required; migrate the original database before switching configuration",
    );
  const file = resolve(url.slice(5));
  mkdirSync(dirname(file), { recursive: true });
  const adapter = new PrismaBetterSqlite3(
    { url: "file:" + file, timeout: 1000 },
    { timestampFormat: "unixepoch-ms" },
  );
  const connect = adapter.connect.bind(adapter);
  adapter.connect = async () => {
    const connection = await connect();
    await connection.executeScript(
      "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; PRAGMA cache_size=-8192; PRAGMA mmap_size=0; PRAGMA busy_timeout=1000; PRAGMA wal_autocheckpoint=1000;",
    );
    return connection;
  };
  const client = new PrismaClient({ adapter });
  const access = new BoundedQueue(128),
    writes = new BoundedQueue(20);
  const context = new AsyncLocalStorage<boolean>(),
    transactions = new WeakSet<object>();
  // The adapter uses one SQLite connection. Isolate reads from an in-flight write too.
  const models = new Map<PropertyKey, unknown>();
  const proxy = new Proxy(client, {
    get(target, property) {
      if (property === "$transaction")
        throw new Error("Use writeTransaction instead of db.$transaction");
      const value = Reflect.get(target, property, target);
      if (typeof value === "function")
        return (...args: unknown[]) =>
          context.getStore()
            ? Reflect.apply(value, target, args)
            : access.run(() =>
                context.run(true, () =>
                  Promise.resolve(Reflect.apply(value, target, args)),
                ),
              );
      if (
        typeof property === "string" &&
        !property.startsWith("$") &&
        value &&
        typeof value === "object"
      ) {
        if (!models.has(property))
          models.set(
            property,
            new Proxy(value, {
              get(delegate, method) {
                const operation = Reflect.get(delegate, method, delegate);
                return typeof operation === "function"
                  ? (...args: unknown[]) =>
                      context.getStore()
                        ? Reflect.apply(operation, delegate, args)
                        : access.run(() =>
                            context.run(true, () =>
                              Promise.resolve(
                                Reflect.apply(operation, delegate, args),
                              ),
                            ),
                          )
                  : operation;
              },
            }),
          );
        return models.get(property);
      }
      return value;
    },
  }) as PrismaClient;
  return { client, db: proxy, access, writes, context, transactions };
}
const globalDb = globalThis as typeof globalThis & {
  bookroomSQLite?: ReturnType<typeof runtime>;
};
const state = globalDb.bookroomSQLite ?? runtime();
globalDb.bookroomSQLite = state;
export const db = state.db;
export type Tx = Prisma.TransactionClient;
export function writeTransaction<T>(
  work: (tx: Tx) => Promise<T>,
  options?: { timeout?: number },
) {
  return state.writes.run(() =>
    state.access.run(() =>
      state.context.run(true, () =>
        state.client.$transaction(
          async (tx) => {
            state.transactions.add(tx);
            try {
              return await work(tx);
            } finally {
              state.transactions.delete(tx);
            }
          },
          { maxWait: 5000, timeout: options?.timeout ?? 10000 },
        ),
      ),
    ),
  );
}
export async function lock(tx: Tx, _scope: number, _key = "") {
  if (!state.transactions.has(tx))
    throw new Error("Atomic operation requires a queued write transaction");
}
