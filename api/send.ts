import { handleSend } from "./_lib/handlers.js";
import { getBackend } from "./_store.js";

export async function POST(request: Request): Promise<Response> {
  return handleSend(request, { backend: getBackend(), now: Date.now });
}

// handleSend answers any other method with 405 METHOD_NOT_ALLOWED.
export const GET = POST;
export const PUT = POST;
export const PATCH = POST;
export const DELETE = POST;
export const HEAD = POST;
export const OPTIONS = POST;
