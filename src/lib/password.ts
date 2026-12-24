// Rule 2.1: passwords are hashed with bcrypt, never stored as plain text.
// Hashes from before the switch ("scrypt$salt$hash") still verify, so no
// existing account breaks; scripts/db-seed-users.mjs writes bcrypt too.
import "server-only";
import bcrypt from "bcryptjs";
import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const COST = 10;
const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, COST);
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  if (stored.startsWith("$2")) return bcrypt.compare(password, stored);
  const [algo, salt, hash] = stored.split("$");
  if (algo !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = await scryptAsync(password, Buffer.from(salt, "base64url"), expected.length);
  return timingSafeEqual(actual, expected);
}
