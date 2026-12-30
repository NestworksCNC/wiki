type RandomCrypto = {
  randomUUID?: () => string;
  getRandomValues?: (bytes: Uint8Array) => Uint8Array;
};

function readCrypto(): RandomCrypto | undefined {
  if (typeof globalThis === 'undefined') return undefined;
  return (globalThis as { crypto?: RandomCrypto }).crypto;
}

function fillRandomBytes(
  bytes: Uint8Array,
  cryptoApi: RandomCrypto | undefined,
): void {
  if (typeof cryptoApi?.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
    return;
  }
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Math.floor(Math.random() * 256);
  }
}

function formatUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

/** 局域网 HTTP 没有 crypto.randomUUID。getRandomValues 仍可用，用来生成 UUID。 */
export function createRandomId(): string {
  const cryptoApi = readCrypto();
  if (typeof cryptoApi?.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  const bytes = new Uint8Array(16);
  fillRandomBytes(bytes, cryptoApi);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return formatUuid(bytes);
}
