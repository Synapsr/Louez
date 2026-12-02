const DEFAULT_CALLBACK_URL = '/dashboard';

/** A placeholder origin: a path resolved against it must stay on it. */
const SAME_ORIGIN = 'https://louez.invalid';

export const LOGIN_CALLBACK_PATH_HEADER = 'x-louez-login-callback-path';

/**
 * `value` as a path of this app, normalized, or null. Never another site,
 * whatever its spelling: an absolute URL, `//host`, `/\host`, a tab inside
 * the slashes, `/a/..//host` (which normalizes to `//host`), a `javascript:`
 * URL. An OAuth authorization request, with its encoded redirect URI, dots
 * and `+`, is a path of this app like any other.
 */
export function internalPath(value: string | null | undefined): string | null {
  if (!value?.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(value, SAME_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== SAME_ORIGIN || url.pathname.startsWith('//')) {
    return null;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function sanitizeCallbackUrl(
  input: string | null | undefined,
  appUrl?: string,
): string {
  if (!input) {
    return DEFAULT_CALLBACK_URL;
  }

  if (input.startsWith('/')) {
    return internalPath(input) ?? DEFAULT_CALLBACK_URL;
  }

  if (!appUrl) {
    return DEFAULT_CALLBACK_URL;
  }

  try {
    const parsedCallbackUrl = new URL(input);
    const appDomain = new URL(appUrl).hostname;

    if (
      parsedCallbackUrl.hostname === appDomain ||
      parsedCallbackUrl.hostname.endsWith(`.${appDomain}`)
    ) {
      return input;
    }
  } catch {
    return DEFAULT_CALLBACK_URL;
  }

  return DEFAULT_CALLBACK_URL;
}

export function createLoginUrl(
  callbackUrl: string | null | undefined,
  appUrl?: string,
): string {
  const searchParams = new URLSearchParams({
    callbackUrl: sanitizeCallbackUrl(callbackUrl, appUrl),
  });

  return `/login?${searchParams.toString()}`;
}
