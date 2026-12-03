import { createMemoryBackend } from "./_lib/memoryStore.js";
import type { Backend } from "./_lib/store.js";
import { createUpstashBackend } from "./_lib/upstashStore.js";

type Credentials = { readonly url: string; readonly token: string };

// Exported for unit testing. Pure function; does not read process.env directly.
export function resolveCredentials(
  env: Partial<Record<string, string>>,
): Credentials | null {
  const url1 = env["UPSTASH_REDIS_REST_URL"];
  const tok1 = env["UPSTASH_REDIS_REST_TOKEN"];
  if (url1 && tok1) return { url: url1, token: tok1 };
  const url2 = env["KV_REST_API_URL"];
  const tok2 = env["KV_REST_API_TOKEN"];
  if (url2 && tok2) return { url: url2, token: tok2 };
  return null;
}

// The only file that reads process.env.
// One backend per process, chosen on first use. Memory is used when neither
// credential pair is configured (local `vercel dev` and tests).
let backend: Backend | undefined;

export function getBackend(): Backend {
  if (backend) return backend;
  const creds = resolveCredentials(process.env);
  backend = creds ? createUpstashBackend(creds) : createMemoryBackend();
  return backend;
}
