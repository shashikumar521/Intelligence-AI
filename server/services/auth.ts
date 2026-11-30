import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";

export interface AuthenticatedSession {
  userId: string;
  email: string;
  name: string;
  isGuest: boolean;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthenticatedSession;
}

export const SESSION_COOKIE_NAME = "iai_session";
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
let ephemeralSecret: Buffer | null = null;

function getSigningSecret(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) {
    return crypto.createHash("sha256").update(configured).digest();
  }
  const envSeed = [
    process.env.DATABASE_URL?.trim() || "",
    process.env.GROQ_API_KEY?.trim() || "",
    process.env.CLOUDFLARE_API_TOKEN?.trim() || "",
  ]
    .filter(Boolean)
    .join("|");
  if (envSeed) {
    return crypto
      .createHmac("sha256", "intelligence-ai-session-fallback-v1")
      .update(envSeed)
      .digest();
  }
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32);
  }
  return ephemeralSecret;
}

export function hashPassword(
  password: string,
  existingSalt?: string
): {
  hash: string;
  salt: string;
} {
  const salt = existingSalt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return { hash: derived, salt };
}

export function verifyPassword(
  password: string,
  expectedHash: string,
  salt: string
): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function signSessionToken(params: {
  userId: string;
  email: string;
  name: string;
  isGuest: boolean;
}): { token: string; expiresAt: number } {
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload: AuthenticatedSession = {
    userId: params.userId,
    email: params.email,
    name: params.name,
    isGuest: params.isGuest,
    exp,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url");
  return {
    token: `${encodedPayload}.${sig}`,
    expiresAt: exp,
  };
}

export function verifySessionToken(token: string): AuthenticatedSession | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [encodedPayload, providedSig] = parts;
    if (!encodedPayload || !providedSig) return null;

    const expectedSig = crypto
      .createHmac("sha256", getSigningSecret())
      .update(encodedPayload)
      .digest("base64url");

    const providedBuf = Buffer.from(providedSig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return null;
    }

    const decoded = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as AuthenticatedSession;

    if (!decoded?.userId || !decoded?.exp || decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== "string") return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function extractCookieToken(req: Request): string | null {
  const rawCookie = req.headers.cookie;
  if (!rawCookie || typeof rawCookie !== "string") return null;
  const pairs = rawCookie.split(";");
  for (const part of pairs) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const name = part.slice(0, eqIdx).trim();
    if (name === SESSION_COOKIE_NAME) {
      const value = part.slice(eqIdx + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  return (
    req.secure ||
    forwardedProto === "https" ||
    Boolean(process.env.VERCEL)
  );
}

/**
 * Sets an HttpOnly signed session cookie so both authenticated users and
 * isolated guest sessions persist seamlessly across page refreshes without
 * ever storing tokens in localStorage or sessionStorage.
 */
export function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(TOKEN_TTL_MS / 1000);
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${maxAgeSec}`,
  ];
  if (https) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "Max-Age=0",
  ];
  if (https) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

function isValidSameOriginOrAjax(req: Request): boolean {
  // Safe read-only methods don't mutate state
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return true;
  }
  if (req.headers["x-requested-with"]) {
    return true;
  }
  const origin = req.headers.origin;
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (!origin || !host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const bearerToken = extractBearerToken(req);
  if (bearerToken) {
    const session = verifySessionToken(bearerToken);
    if (!session) {
      res.status(401).json({
        error:
          "Your workspace session has expired or is invalid. Please sign in again.",
        code: "SESSION_EXPIRED",
      });
      return;
    }
    req.auth = session;
    next();
    return;
  }

  // Fallback to HttpOnly session cookie (with CSRF Origin / X-Requested-With check on mutations)
  const cookieToken = extractCookieToken(req);
  if (cookieToken) {
    if (!isValidSameOriginOrAjax(req)) {
      res.status(403).json({
        error: "Cross-origin request blocked. Include an Authorization header.",
        code: "CSRF_BLOCKED",
      });
      return;
    }
    const session = verifySessionToken(cookieToken);
    if (!session) {
      res.status(401).json({
        error:
          "Your workspace session has expired or is invalid. Please sign in again.",
        code: "SESSION_EXPIRED",
      });
      return;
    }
    req.auth = session;
    next();
    return;
  }

  res.status(401).json({
    error:
      "Authentication required. Please sign in or start a workspace session.",
    code: "AUTH_REQUIRED",
  });
}
