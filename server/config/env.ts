export const REQUIRED_ENV_VARS = [
  "GROQ_API_KEY",
  "GROQ_MODEL",
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_EMBEDDING_MODEL",
  "DATABASE_URL",
] as const;

export type RequiredEnvVar = (typeof REQUIRED_ENV_VARS)[number];

export interface EnvValidationResult {
  valid: boolean;
  missing: RequiredEnvVar[];
  configured: RequiredEnvVar[];
}

export function validateRequiredEnv(): EnvValidationResult {
  const missing: RequiredEnvVar[] = [];
  const configured: RequiredEnvVar[] = [];

  for (const key of REQUIRED_ENV_VARS) {
    const val = process.env[key];
    if (!val || !val.trim()) {
      missing.push(key);
    } else {
      configured.push(key);
    }
  }

  return {
    valid: missing.length === 0,
    missing,
    configured,
  };
}

export function getMissingForGroup(
  keys: readonly RequiredEnvVar[]
): RequiredEnvVar[] {
  return keys.filter((key) => !process.env[key]?.trim());
}

export function logStartupEnvValidation(): EnvValidationResult {
  const result = validateRequiredEnv();
  if (result.valid) {
    console.log(
      `[env] All ${REQUIRED_ENV_VARS.length} required environment variables are configured.`
    );
  } else {
    console.warn(
      `[env] Startup configuration incomplete. Missing variable(s): ${result.missing.join(
        ", "
      )}. Affected API routes will return HTTP 503 configuration errors until set.`
    );
  }
  return result;
}
