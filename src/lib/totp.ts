import * as OTPAuth from "otpauth";

const ISSUER = "Voltora";

export function generateTotpSecret(): string {
  return new OTPAuth.Secret({ size: 20 }).base32;
}

function buildTotp(secretBase32: string, label: string): OTPAuth.TOTP {
  return new OTPAuth.TOTP({
    issuer: ISSUER,
    label,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
}

export function totpUri(secretBase32: string, accountLabel: string): string {
  return buildTotp(secretBase32, accountLabel).toString();
}

export function verifyTotp(secretBase32: string, token: string): boolean {
  const clean = token.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  try {
    return buildTotp(secretBase32, "verify").validate({ token: clean, window: 1 }) !== null;
  } catch {
    return false;
  }
}

/** Current code for a secret. Used by scripts/totp.ts and tests, never shown in the UI. */
export function currentTotp(secretBase32: string, timestamp?: number): string {
  return buildTotp(secretBase32, "cli").generate({ timestamp });
}
