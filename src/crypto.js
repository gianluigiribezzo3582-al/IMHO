const enc = new TextEncoder();

export const toHex = (buf) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export const randomHex = (bytes) => toHex(crypto.getRandomValues(new Uint8Array(bytes)));

export const sha256 = async (text) => toHex(await crypto.subtle.digest("SHA-256", enc.encode(text)));

export function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// 20 caratteri senza simboli ambigui (100 bit), a gruppi di 5.
export function recoveryCode() {
  const alphabet = "ABCDEFGHJKMNPQRSTVWXYZ0123456789";
  const chars = [...crypto.getRandomValues(new Uint8Array(20))].map((b) => alphabet[b % 32]);
  return chars.join("").match(/.{5}/g).join("-");
}

export async function hmac(secret, text) {
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
}
