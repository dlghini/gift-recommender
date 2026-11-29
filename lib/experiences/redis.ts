import { Redis } from "@upstash/redis";

/** Null when Upstash isn't configured; everything that uses it works without it. */
export const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? Redis.fromEnv() : null;
