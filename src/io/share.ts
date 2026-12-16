/**
 * Share a model as a link: the whole document is compressed into the URL fragment (#m=…).
 * Nothing goes to a server; whoever opens the link gets their own copy.
 */
import type { FormaDocument } from '../core/model';
import { deserialize } from '../core/persistence';

export const SHARE_PREFIX = '#m=';
/** longer links break in many mail and chat programs; the browser itself takes ~2 MB */
export const SHARE_MAX = 2_000_000;

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function encodeDoc(doc: FormaDocument): Promise<string> {
  const json = JSON.stringify(doc);
  return toBase64Url(await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw')));
}

/** Throws an Error whose message is an i18n key (as deserialize). */
export async function decodeDoc(code: string): Promise<FormaDocument> {
  let text: string;
  try {
    text = new TextDecoder().decode(await pipe(fromBase64Url(code), new DecompressionStream('deflate-raw')));
  } catch {
    throw new Error('share.broken');
  }
  return deserialize(text);
}

export function shareUrl(base: string, code: string): string {
  return `${base.split('#')[0]}${SHARE_PREFIX}${code}`;
}

/** The model code in a URL fragment, if any. */
export function sharedCode(hash: string): string | null {
  return hash.startsWith(SHARE_PREFIX) ? hash.slice(SHARE_PREFIX.length) : null;
}
