import { timingSafeEqual } from "crypto";
import { ok, withRoute, ApiError } from "@/lib/api";
import { runReminders } from "@/lib/reminders";

// Must run on every call — never cached or pre-rendered.
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization");
  const supplied = header && header.toLowerCase().startsWith("bearer ") ? header.slice(7) : new URL(req.url).searchParams.get("secret") || "";
  const a = Buffer.from(supplied);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * GET / POST /api/cron/reminders — called EVERY MINUTE by a scheduler (see the README).
 * Protected by CRON_SECRET: send it as "Authorization: Bearer <secret>" (Vercel Cron does this
 * automatically) or, for schedulers that cannot set headers, as ?secret=<secret>.
 */
async function handle(req: Request) {
  if (!process.env.CRON_SECRET) throw new ApiError("CRON_SECRET is not set on the server", "CRON_NOT_CONFIGURED", 503);
  if (!authorised(req)) throw new ApiError("Unauthorized", "UNAUTHORIZED", 401);
  return ok(await runReminders());
}

export const GET = withRoute(handle);
export const POST = withRoute(handle);
