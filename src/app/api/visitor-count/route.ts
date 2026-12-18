import { NextRequest, NextResponse } from "next/server";
import {
  getVisitorCounts,
  incrementVisitorCounts,
  getBotCounts,
} from "@/lib/visitor-counter";
import { isBotUserAgent } from "@/lib/bot-detect";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// Local addresses — the local dev/preview server shares the production Redis
// store (same .env credentials), so these visits must never be counted.
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

// Bot detection lives in src/lib/bot-detect.ts (shared with src/proxy.ts).
// Bots are now counted server-side by the proxy on every page request, so a
// bot that also runs this page's client JS must NOT be counted a second time
// here: it is simply kept out of the real-visitor number (read-only).
function isBotRequest(request: NextRequest): boolean {
  return isBotUserAgent(request.headers.get("user-agent"));
}

/**
 * Visitor counter — returns { daily, total, botDaily?, botTotal? }.
 *
 * Real-visitor count skips incrementing (read-only) when:
 *  - the developer-exclusion cookie is present (set when the site is visited
 *    with "?dev=<DEV_EXCLUDE_TOKEN>") so the developer's own visits — from any
 *    network, not just a fixed IP — don't inflate the count, or
 *  - the request comes from a local development environment (NODE_ENV is
 *    "development" or the host is localhost), which needs no cookie at all,
 *  - or the request looks like a known bot/crawler (see src/lib/bot-detect.ts)
 *    — the bot is counted by the proxy on the page request itself, so here it
 *    is only kept out of the public visitor number.
 *
 * The bot counts (botDaily/botTotal) are only ever included in the JSON
 * response when the developer-exclusion cookie is present, so a regular
 * visitor inspecting network requests never sees them — this is a
 * server-side gate, not just a UI one.
 */
export async function GET(request: NextRequest) {
  const hasDevCookie = request.cookies.get("dev_exclude")?.value === "1";
  const isLocal =
    process.env.NODE_ENV === "development" ||
    LOCAL_HOSTNAMES.has(request.nextUrl.hostname);
  const isBot = isBotRequest(request);

  // Per-IP request limit (60/min) — a normal visitor calls this once per page
  // load. The developer (cookie) and local dev are exempt.
  if (!hasDevCookie && !isLocal) {
    const limited = rateLimit(request, "visitor-count", 60);
    if (limited) return limited;
  }

  let counts;
  if (hasDevCookie || isLocal) {
    counts = await getVisitorCounts();
  } else if (isBot) {
    // Counted by the proxy (src/proxy.ts); never counted as a visitor.
    counts = await getVisitorCounts();
  } else {
    counts = await incrementVisitorCounts();
  }

  if (!hasDevCookie) {
    return NextResponse.json(counts);
  }

  const botCounts = await getBotCounts();
  return NextResponse.json({
    ...counts,
    botDaily: botCounts.daily,
    botTotal: botCounts.total,
  });
}
