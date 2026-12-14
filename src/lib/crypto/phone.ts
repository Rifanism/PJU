import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";

function getKeyBuffer(): Buffer {
  const hex =
    process.env.PHONE_ENCRYPTION_KEY ??
    "7f3a9d1c5e8b2046a1f9c3e7b5d2804619a3c5e7f1b9d30582a4c6e8f0b2d416";
  return Buffer.from(hex.slice(0, 64), "hex");
}

export function normalizePhoneNumber(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.startsWith("62")) {
    return "0" + digits.slice(2);
  }
  return digits;
}

/**
 * Menyamarkan nomor WhatsApp untuk tampilan pelacakan publik: 0812-XXXX-8910
 */
export function maskPhoneNumber(input: string): string {
  const normalized = normalizePhoneNumber(input);
  if (normalized.length < 8) {
    return "08XX-XXXX-XXXX";
  }
  const prefix = normalized.slice(0, 4);
  const suffix = normalized.slice(-4);
  return `${prefix}-XXXX-${suffix}`;
}

export function encryptPhoneNumber(phone: string): string {
  const normalized = normalizePhoneNumber(phone);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, getKeyBuffer(), iv);
  const encrypted = Buffer.concat([cipher.update(normalized, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptPhoneNumber(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted phone format");
  }
  const [ivHex, authTagHex, encryptedHex] = parts;
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    getKeyBuffer(),
    Buffer.from(ivHex, "hex")
  );
  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
