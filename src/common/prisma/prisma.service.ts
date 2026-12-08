import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Prisma's default pool is `num_cpus * 2 + 1` connections, and on Railway the
 * container sees the host's CPU count, so the pool could open dozens of
 * connections. Every one is a Postgres backend process holding its own memory,
 * plus buffers in our query engine. This API is low-traffic and its jobs run
 * one query at a time, so a small pool is plenty. An explicit
 * `connection_limit` in DATABASE_URL still wins; DB_CONNECTION_LIMIT sets the
 * default (5).
 */
export function withPoolLimit(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  if (!url.searchParams.has('connection_limit')) {
    const limit = Number.parseInt(process.env.DB_CONNECTION_LIMIT ?? '', 10);
    url.searchParams.set('connection_limit', String(limit > 0 ? limit : 5));
  }
  return url.toString();
}

/**
 * Thin wrapper around PrismaClient that ties the connection lifecycle to the
 * Nest module lifecycle and exposes a health probe. Inject this everywhere a
 * repository needs database access.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const url = withPoolLimit(process.env.DATABASE_URL);
    super({
      ...(url ? { datasources: { db: { url } } } : {}),
      // Surface warnings/errors from the query engine through our logger.
      log: [
        { emit: 'event', level: 'warn' },
        { emit: 'event', level: 'error' },
      ],
    });
  }

  onModuleInit(): void {
    // Connect in the background rather than awaiting here: awaiting would block
    // NestFactory.create() (and therefore app.listen()) until the DB handshake
    // completes, so a slow connection would keep the HTTP server from binding
    // and make a healthcheck-gated deploy fail even though the app is fine.
    // Prisma also connects lazily on first query, so this is purely a warm-up.
    this.$connect()
      .then(() => this.logger.log('Prisma connected to the database'))
      .catch((err) =>
        this.logger.error('Prisma failed to connect on startup (will retry lazily)', {
          error: err instanceof Error ? err.message : String(err),
        }),
      );
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Prisma disconnected from the database');
  }

  /** Lightweight connectivity probe used by the health endpoint. */
  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
