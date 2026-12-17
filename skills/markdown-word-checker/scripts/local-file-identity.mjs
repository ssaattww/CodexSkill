import { fstatSync, lstatSync } from 'node:fs';

// NTFS file identifiers can exceed Number.MAX_SAFE_INTEGER.
export const lstatIdentity = (filename) => lstatSync(filename, { bigint: true });
export const fstatIdentity = (fd) => fstatSync(fd, { bigint: true });

export function hasIdentity(info) {
  // Node exposes the identifier via a signed 64-bit array. Only zero is unavailable.
  return typeof info.dev === 'bigint' && typeof info.ino === 'bigint' && info.ino !== 0n;
}

export function sameIdentity(a, b) {
  return hasIdentity(a) && hasIdentity(b)
    && a.dev === b.dev && a.ino === b.ino && a.mode === b.mode;
}
