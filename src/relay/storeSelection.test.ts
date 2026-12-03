// @vitest-environment node
import { describe, expect, it } from "vitest";
import { resolveCredentials } from "../../api/_store";

const UPSTASH_URL = "https://upstash.example.com";
const UPSTASH_TOKEN = "tok-upstash";
const KV_URL = "https://kv.example.com";
const KV_TOKEN = "tok-kv";

describe("resolveCredentials", () => {
  it("prefers the UPSTASH pair when both pairs are set", () => {
    const creds = resolveCredentials({
      UPSTASH_REDIS_REST_URL: UPSTASH_URL,
      UPSTASH_REDIS_REST_TOKEN: UPSTASH_TOKEN,
      KV_REST_API_URL: KV_URL,
      KV_REST_API_TOKEN: KV_TOKEN,
    });
    expect(creds).toEqual({ url: UPSTASH_URL, token: UPSTASH_TOKEN });
  });

  it("uses the UPSTASH pair when only the UPSTASH pair is set", () => {
    const creds = resolveCredentials({
      UPSTASH_REDIS_REST_URL: UPSTASH_URL,
      UPSTASH_REDIS_REST_TOKEN: UPSTASH_TOKEN,
    });
    expect(creds).toEqual({ url: UPSTASH_URL, token: UPSTASH_TOKEN });
  });

  it("uses the KV pair when only the KV pair is set", () => {
    const creds = resolveCredentials({
      KV_REST_API_URL: KV_URL,
      KV_REST_API_TOKEN: KV_TOKEN,
    });
    expect(creds).toEqual({ url: KV_URL, token: KV_TOKEN });
  });

  it("returns null when neither pair is set", () => {
    expect(resolveCredentials({})).toBeNull();
  });

  it("returns null when only one of the UPSTASH variables is set", () => {
    expect(resolveCredentials({ UPSTASH_REDIS_REST_URL: UPSTASH_URL })).toBeNull();
    expect(resolveCredentials({ UPSTASH_REDIS_REST_TOKEN: UPSTASH_TOKEN })).toBeNull();
  });

  it("returns null when only one of the KV variables is set", () => {
    expect(resolveCredentials({ KV_REST_API_URL: KV_URL })).toBeNull();
    expect(resolveCredentials({ KV_REST_API_TOKEN: KV_TOKEN })).toBeNull();
  });
});
