import { randomBelow } from "./util.js";

export const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const GROUP = `[${ALPHABET}]{4}`;
export const VARIATION_PATTERN = new RegExp(`^${GROUP}(?:-${GROUP}){5}$`);
const CODE_LENGTH = 24;

export function createVariationCode(random = randomBelow) {
  let raw = "";
  for (let index = 0; index < CODE_LENGTH; index++) raw += ALPHABET[random(32)];
  return raw.match(/.{4}/g).join("-");
}

export function parseVariationCode(input) {
  if (typeof input !== "string") return undefined;
  const raw = input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (raw.length !== CODE_LENGTH || [...raw].some((character) => !ALPHABET.includes(character))) {
    return undefined;
  }
  return raw.match(/.{4}/g).join("-");
}

export const assertCode = (code) => {
  if (typeof code !== "string" || !VARIATION_PATTERN.test(code)) {
    throw new Error("Invalid variation code");
  }
};

const fnv1a = (text) => {
  let hash = 2166136261;
  for (const character of text) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  }
  return hash;
};

export function variationFamily(code, fontStyle = "regular") {
  assertCode(code);
  const suffix =
    fontStyle === "regular" ? "" : fontStyle[0].toUpperCase() + fontStyle.slice(1);
  return `SansAI${fnv1a(`sans-ai-family:${code}`)
    .toString(16)
    .toUpperCase()
    .padStart(8, "0")}${fnv1a(`${code}:sans-ai`).toString(16).toUpperCase().padStart(8, "0")}${suffix}`;
}

const rotl = (value, bits) => ((value << bits) | (value >>> (32 - bits))) >>> 0;
const mix = (value) => {
  value = Math.imul(value ^ (value >>> 16), 2246822507);
  value = Math.imul(value ^ (value >>> 13), 3266489909);
  return (value ^ (value >>> 16)) >>> 0;
};

export function variationRandom(code) {
  assertCode(code);
  const words = [0, 0, 0, 0];
  let bit = 0;
  for (const character of code.replaceAll("-", "")) {
    const value = ALPHABET.indexOf(character);
    for (let shift = 4; shift >= 0; shift--, bit++) {
      if ((value >> shift) & 1) {
        words[bit >> 5] = (words[bit >> 5] | (1 << (bit & 31))) >>> 0;
      }
    }
  }
  let a = mix(words[0] ^ 2654435769);
  let b = mix(words[1] ^ 2135587861);
  let c = mix(words[2] ^ 2246822507);
  let d = mix(words[3] ^ 3266489909);
  if (!(a | b | c | d)) d = 1;
  const next = () => {
    const result = Math.imul(rotl(Math.imul(b, 5) >>> 0, 7), 9) >>> 0;
    const t = b << 9;
    c ^= a;
    d ^= b;
    b ^= c;
    a ^= d;
    c ^= t;
    d = rotl(d, 11);
    return result;
  };
  for (let index = 0; index < 16; index++) next();
  return (n) => {
    if (!Number.isInteger(n) || n < 1 || n > 4294967296) {
      throw new RangeError("variationRandom needs 1 <= n <= 2^32");
    }
    const limit = Math.floor(4294967296 / n) * n;
    let value;
    do {
      value = next();
    } while (value >= limit);
    return value % n;
  };
}
