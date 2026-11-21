const DEFAULT_API_BASE = "/api/v1";
const LOOPBACK_HOSTS: Record<string, true> = {
  localhost: true,
  "127.0.0.1": true,
  "[::1]": true,
  "::1": true,
};

function stripTrailingSlash(value: string): string {
  return value.length > 1 ? value.replace(/\/+$/u, "") : value;
}

/**
 * Resolves the browser-facing API base.
 *
 * A loopback origin baked at build time (for example
 * `http://localhost:8000/api/v1`) only reaches the backend when the page itself
 * is served from loopback. For any remote page it would make the browser call
 * the visitor's own machine, so fall back to the same-origin reverse proxy.
 */
export function resolveApiBase(
  configured: string | undefined,
  pageOrigin?: string,
): string {
  const value = configured?.trim();
  if (!value) return DEFAULT_API_BASE;
  if (value.startsWith("/")) return stripTrailingSlash(value);

  let configuredUrl: URL;
  try {
    configuredUrl = new URL(value);
  } catch {
    return DEFAULT_API_BASE;
  }
  if (configuredUrl.protocol !== "http:" && configuredUrl.protocol !== "https:") {
    return DEFAULT_API_BASE;
  }

  if (
    LOOPBACK_HOSTS[configuredUrl.hostname] !== true
    && !configuredUrl.hostname.endsWith(".localhost")
  ) {
    return stripTrailingSlash(configuredUrl.toString());
  }

  let pageIsLoopback = false;
  if (pageOrigin) {
    try {
      const pageHost = new URL(pageOrigin).hostname;
      pageIsLoopback =
        LOOPBACK_HOSTS[pageHost] === true || pageHost.endsWith(".localhost");
    } catch {
      pageIsLoopback = false;
    }
  }
  if (!pageIsLoopback) {
    return DEFAULT_API_BASE;
  }
  return stripTrailingSlash(configuredUrl.toString());
}

export const API_BASE = resolveApiBase(
  process.env.NEXT_PUBLIC_API_URL,
  typeof window === "undefined" ? undefined : window.location.origin,
);
