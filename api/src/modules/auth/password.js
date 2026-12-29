import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

const ALGORITHM = 'argon2id';
const VERSION = 19;
const MEMORY_KIB = 19456;
const PASSES = 2;
const PARALLELISM = 1;
const TAG_LENGTH = 32;
const SALT_LENGTH = 16;

function derive({ message, nonce, memory = MEMORY_KIB, passes = PASSES, parallelism = PARALLELISM, tagLength = TAG_LENGTH }) {
  return new Promise((resolve, reject) => {
    argon2(
      ALGORITHM,
      { message, nonce, memory, passes, parallelism, tagLength },
      (error, derivedKey) => {
        if (error) {
          reject(error);
        } else {
          resolve(derivedKey);
        }
      },
    );
  });
}

function toBase64(buffer) {
  return buffer.toString('base64').replace(/=+$/u, '');
}

export async function hashSecret(secret) {
  const nonce = randomBytes(SALT_LENGTH);
  const tag = await derive({ message: Buffer.from(secret, 'utf8'), nonce });
  return `$${ALGORITHM}$v=${VERSION}$m=${MEMORY_KIB},t=${PASSES},p=${PARALLELISM}$${toBase64(nonce)}$${toBase64(tag)}`;
}

export async function verifySecret(secret, encodedHash) {
  if (typeof secret !== 'string' || typeof encodedHash !== 'string') {
    return false;
  }

  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/u.exec(
    encodedHash,
  );
  if (!match) {
    return false;
  }

  const [, memory, passes, parallelism, encodedNonce, encodedTag] = match;
  const nonce = Buffer.from(encodedNonce, 'base64');
  const expected = Buffer.from(encodedTag, 'base64');
  if (nonce.length < 8 || expected.length < 16) {
    return false;
  }

  try {
    const actual = await derive({
      message: Buffer.from(secret, 'utf8'),
      nonce,
      memory: Number(memory),
      passes: Number(passes),
      parallelism: Number(parallelism),
      tagLength: expected.length,
    });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

let dummyHashPromise;

export async function verifyAgainstDummy(secret) {
  if (!dummyHashPromise) {
    dummyHashPromise = hashSecret('getayco-dummy-secret-for-timing');
  }
  await verifySecret(secret, await dummyHashPromise);
}
