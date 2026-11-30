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

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
let ephemeralSecret: Buffer | null = null;

function getSigningSecret(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) {
    return crypto.createHash("sha256").update(configured).digest();
  }
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32);
  }
  return ephemeralSecret;
}

export function hashPassword(password: string, existingSalt?: string): {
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

export function verifySessionToken(
  token: string
): AuthenticatedSession | null {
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

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({
      error: "Authentication required. Please sign in or start a workspace session.",
      code: "AUTH_REQUIRED",
    });
    return;
  }

  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({
      error: "Your workspace session has expired or is invalid. Please sign in again.",
      code: "SESSION_EXPIRED",
    });
    return;
  }

  req.auth = session;
  next();
}
