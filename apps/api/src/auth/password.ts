import { argon2id } from 'hash-wasm';
import crypto from 'crypto';

const MIN_MEMORY_KB = 1024;
const MAX_MEMORY_KB = 262144;
const MIN_ITERATIONS = 1;
const MAX_ITERATIONS = 20;
const MIN_PARALLELISM = 1;
const MAX_PARALLELISM = 16;
const MIN_SALT_BYTES = 8;
const MAX_SALT_BYTES = 64;
const MIN_HASH_BYTES = 16;
const MAX_HASH_BYTES = 64;
const MAX_PASSWORD_LENGTH = 256;

// Known example/placeholder salt from .env.example that must never authenticate
const PLACEHOLDER_SALTS = new Set<string>(['dGVzdHNhbHR2YWx1ZQ']);

const BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

interface ParsedArgon2idHash {
  memorySize: number;
  iterations: number;
  parallelism: number;
  salt: Buffer;
  expectedHash: Buffer;
}

function parseArgon2idPhcHash(encodedHash: string): ParsedArgon2idHash | null {
  if (!encodedHash || typeof encodedHash !== 'string' || encodedHash.length > 512) {
    return null;
  }

  const parts = encodedHash.split('$');
  if (parts.length !== 6 || parts[0] !== '' || parts[1] !== 'argon2id' || parts[2] !== 'v=19') {
    return null;
  }

  const paramsMatch = /^m=(\d+),t=(\d+),p=(\d+)$/.exec(parts[3]);
  if (!paramsMatch) {
    return null;
  }

  const memorySize = Number.parseInt(paramsMatch[1], 10);
  const iterations = Number.parseInt(paramsMatch[2], 10);
  const parallelism = Number.parseInt(paramsMatch[3], 10);

  if (
    !Number.isInteger(memorySize) ||
    memorySize < MIN_MEMORY_KB ||
    memorySize > MAX_MEMORY_KB ||
    !Number.isInteger(iterations) ||
    iterations < MIN_ITERATIONS ||
    iterations > MAX_ITERATIONS ||
    !Number.isInteger(parallelism) ||
    parallelism < MIN_PARALLELISM ||
    parallelism > MAX_PARALLELISM
  ) {
    return null;
  }

  const saltB64 = parts[4];
  const hashB64 = parts[5];

  if (!saltB64 || !hashB64 || PLACEHOLDER_SALTS.has(saltB64)) {
    return null;
  }

  if (!BASE64_REGEX.test(saltB64) || !BASE64_REGEX.test(hashB64)) {
    return null;
  }

  const salt = Buffer.from(saltB64, 'base64');
  const expectedHash = Buffer.from(hashB64, 'base64');

  if (
    salt.length < MIN_SALT_BYTES ||
    salt.length > MAX_SALT_BYTES ||
    expectedHash.length < MIN_HASH_BYTES ||
    expectedHash.length > MAX_HASH_BYTES
  ) {
    return null;
  }

  return { memorySize, iterations, parallelism, salt, expectedHash };
}

/**
 * Validate whether an encoded string is a well-formed, non-placeholder Argon2id PHC hash.
 */
export function isValidArgon2idHash(encodedHash: string): boolean {
  return parseArgon2idPhcHash(encodedHash) !== null;
}

/**
 * Hash password with Argon2id using hash-wasm.
 * Returns standard PHC encoded string: $argon2id$v=19$m=65536,t=3,p=4$<salt>$<hash>
 */
export async function hashPassword(password: string): Promise<string> {
  if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error('Password must be a non-empty string within length bounds');
  }

  const salt = crypto.randomBytes(16);
  return argon2id({
    password,
    salt,
    parallelism: 4,
    iterations: 3,
    memorySize: 65536, // 64 MB
    hashLength: 32,
    outputType: 'encoded',
  });
}

let dummyHashPromise: Promise<string> | null = null;

/**
 * Ephemeral unmatchable Argon2id hash generated per process for constant-time
 * password verification when username is unknown or configuration is invalid.
 */
export async function getDummyArgon2idHash(): Promise<string> {
  if (!dummyHashPromise) {
    const randomSecret = crypto.randomBytes(32).toString('hex');
    dummyHashPromise = hashPassword(randomSecret);
  }
  return dummyHashPromise;
}

/**
 * Verify a plaintext password against a valid Argon2id PHC encoded hash.
 * Fails closed on placeholder, malformed, or unsupported hashes.
 */
export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  try {
    if (!password || typeof password !== 'string' || password.length > MAX_PASSWORD_LENGTH) {
      return false;
    }

    const parsed = parseArgon2idPhcHash(encodedHash);
    if (!parsed) {
      return false;
    }

    const computedEncoded = await argon2id({
      password,
      salt: parsed.salt,
      parallelism: parsed.parallelism,
      iterations: parsed.iterations,
      memorySize: parsed.memorySize,
      hashLength: parsed.expectedHash.length,
      outputType: 'encoded',
    });

    const computedParts = computedEncoded.split('$');
    const computedHashB64 = computedParts[5];
    if (!computedHashB64) {
      return false;
    }

    const computedHash = Buffer.from(computedHashB64, 'base64');
    if (computedHash.length !== parsed.expectedHash.length) {
      return false;
    }

    return crypto.timingSafeEqual(computedHash, parsed.expectedHash);
  } catch {
    return false;
  }
}
