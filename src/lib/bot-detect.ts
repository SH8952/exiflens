/**
 * Shared bot/crawler detection (used by the visitor-count API and the proxy).
 *
 * Matched case-insensitively against the raw User-Agent. A generic
 * "bot|crawler|spider" fallback catches anything not named explicitly; the
 * tail of the list covers crawlers/tools whose UA has no "bot" in it:
 * AdSense (Mediapartners-Google), Search Console URL inspection, headless
 * Chrome, Lighthouse/PageSpeed, Daum's crawler (Daumoa), and the crawlers that
 * Vercel's bot report names without "bot" (meta-webindexer, exauser,
 * seranking, semrush). Never match a bare "daum": the Daum mobile app's
 * in-app browser UA contains "DaumApps/<ver>" and those are real users.
 */
export const BOT_UA_PATTERN =
  /bot|crawler|spider|slurp|googlebot|bingbot|yeti|duckduckbot|baiduspider|yandexbot|facebookexternalhit|twitterbot|linkedinbot|applebot|ahrefsbot|semrushbot|mj12bot|dotbot|petalbot|gptbot|chatgpt-user|ccbot|claudebot|claude-web|anthropic-ai|perplexitybot|google-extended|bytespider|archive\.org_bot|mediapartners-google|google-inspectiontool|headlesschrome|lighthouse|daumoa|daum\/\d|meta-webindexer|exauser|seranking|semrush/i;

export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  return BOT_UA_PATTERN.test(userAgent ?? "");
}
