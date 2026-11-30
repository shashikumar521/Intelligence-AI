export interface NormalizedError {
  message: string;
  code?: string;
  retryable: boolean;
  sessionExpired?: boolean;
}

export function formatUserFacingError(err: unknown, fallback?: string): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "string"
      ? err
      : fallback || "Something went wrong. Please try again.";

  const lower = raw.toLowerCase();

  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("load failed")
  ) {
    return "Network connection interrupted. Check your connection and try again.";
  }

  if (lower.includes("invalid api key") || lower.includes("unauthorized")) {
    return "Upstream AI service authentication failed. Verify the server API key configuration.";
  }

  if (lower.includes("rate limit") || lower.includes("429")) {
    return "AI service rate limit reached. Wait a few seconds and retry.";
  }

  if (lower.includes("session has expired") || lower.includes("auth_required")) {
    return "Your workspace session has expired. Please sign in or refresh your session.";
  }

  return raw;
}

export async function parseApiErrorResponse(
  res: Response,
  fallback: string
): Promise<NormalizedError> {
  let payload: {
    error?: string;
    code?: string;
    configurationRequired?: boolean;
  } = {};

  try {
    payload = (await res.json()) as typeof payload;
  } catch {
    // non-JSON response
  }

  const sessionExpired =
    res.status === 401 ||
    payload.code === "SESSION_EXPIRED" ||
    payload.code === "AUTH_REQUIRED";

  const rawMessage =
    payload.error ||
    (res.status === 413
      ? "The uploaded file or text exceeds the maximum allowed size."
      : res.status === 503
      ? "Required backend service is not configured yet."
      : `${fallback} (HTTP ${res.status})`);

  return {
    message: formatUserFacingError(rawMessage, fallback),
    code: payload.code,
    sessionExpired,
    retryable:
      !payload.configurationRequired &&
      res.status !== 400 &&
      res.status !== 413 &&
      res.status !== 401,
  };
}
