/**
 * A UUIDv7 (RFC 9562), like the server's ids: a millisecond timestamp, then 74 random bits. Ids made
 * later sort later, so they land at the end of an index instead of anywhere in it. Built from
 * `getRandomValues`, which exists in every context (`crypto.randomUUID` is v4, and only in secure
 * contexts: a phone opening the dev server by its LAN address over http has none).
 */
export function newId(now = Date.now()): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  // 48-bit big-endian; division, since JS bit operators stop at 32 bits
  let timeMs = now;
  for (let i = 5; i >= 0; i--) {
    bytes[i] = timeMs % 256;
    timeMs = Math.floor(timeMs / 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
