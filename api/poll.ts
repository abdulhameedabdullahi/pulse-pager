import { handlePoll } from "../src/relay/handlers";
import { getBackend } from "./_store";

export async function GET(request: Request): Promise<Response> {
  return handlePoll(request, { backend: getBackend(), now: Date.now });
}

// handlePoll answers any other method with 405 METHOD_NOT_ALLOWED.
export const POST = GET;
export const PUT = GET;
export const PATCH = GET;
export const DELETE = GET;
export const HEAD = GET;
export const OPTIONS = GET;
