import { createMemoryBackend } from "./_lib/memoryStore.js";
import type { Backend } from "./_lib/store.js";
import { createUpstashBackend } from "./_lib/upstashStore.js";

// The only file that reads process.env.
// One backend per process, chosen on first use. Memory is used when Upstash is
// not configured (local `vercel dev` and tests). Each warm Vercel instance has its own.
let backend: Backend | undefined;

export function getBackend(): Backend {
  if (backend) return backend;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  backend = url && token ? createUpstashBackend({ url, token }) : createMemoryBackend();
  return backend;
}
