/**
 * Moving a player's games when the game itself moves address.
 *
 * What a browser keeps is kept per address: the history, the settings and the
 * unfinished deals on `thrd-gh.github.io` are not the ones on `dandoku.com`,
 * and no page on either can read the other's. So when the old address starts
 * sending people to the new one, anything saved at the old one becomes
 * unreachable — still there, but behind a door nobody walks through again.
 *
 * The games therefore travel in the link. Everything the export holds is
 * squeezed and written into the fragment, the part after the `#`, which the
 * browser never sends to the server: the host at the other end serves its page
 * without ever receiving what the link is carrying. The copy at that address
 * reads it as it starts, takes the games in, and clears the link.
 *
 * Lifted from kakuro's `src/game/transfer.ts`, which does the same job for a
 * button in Settings rather than for a redirect.
 *
 * This module imports nothing from the rest of the app, so another DanDoku
 * game can take the file as it stands: what differs between games — where the
 * copies live, how a backup is made, how one is taken in — is passed in.
 */

/** The key the games travel under, and the formats they are written in. */
const KEY = 'games';
const PLAIN = '1';
const SQUEEZED = '1z';

/**
 * A link long enough to be refused somewhere between the address bar and the
 * server. Nothing a player can hold should come close — a full history and a
 * tray of part-finished deals squeeze to a few tens of thousands of characters
 * — but a deal here carries its whole grid and deck, so the day someone's does,
 * it must be the saves that stay behind rather than the redirect that breaks.
 */
const MAX_LINK = 200_000;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  // In chunks: the argument list of one call is not a place for a whole save.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  // URL-safe, and unpadded, so nothing on the way rewrites it.
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Gzip, where the browser has it. Everything since 2023 does. */
const canSqueeze = (): boolean =>
  typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function squeeze(bytes: Uint8Array): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

async function open(bytes: Uint8Array): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

/** Everything a device holds, as the text that travels in a link. */
export async function packGames(backup: unknown): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(backup));
  if (!canSqueeze()) return `${PLAIN}.${toBase64(json)}`;
  return `${SQUEEZED}.${toBase64(await squeeze(json))}`;
}

/** And back again. Anything that is not one of ours is refused by name. */
export async function unpackGames(payload: string): Promise<unknown> {
  const dot = payload.indexOf('.');
  const format = dot < 0 ? '' : payload.slice(0, dot);
  if (format !== PLAIN && format !== SQUEEZED) {
    throw new Error('That link does not carry saved games.');
  }

  let bytes: Uint8Array;
  try {
    bytes = fromBase64(payload.slice(dot + 1));
    if (format === SQUEEZED) bytes = await open(bytes);
  } catch {
    throw new Error('That link is damaged, so the games in it could not be read.');
  }

  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new Error('That link is damaged, so the games in it could not be read.');
  }
}

/** What a link is carrying, if it is carrying anything. */
export function payloadInHash(hash: string): string | null {
  return new URLSearchParams(hash.replace(/^#/, '')).get(KEY);
}

/**
 * Taken out of the address before anything is done with it, so a refresh
 * cannot bring the same games in twice and they are not left sitting in the
 * address bar afterwards. Anything else in the fragment is put back.
 */
export function clearPayloadFromHash(): void {
  const url = new URL(window.location.href);
  const rest = new URLSearchParams(url.hash.replace(/^#/, ''));
  if (!rest.has(KEY)) return;
  rest.delete(KEY);
  const left = rest.toString();
  url.hash = left ? `#${left}` : '';
  window.history.replaceState(null, '', url.toString());
}

/**
 * Whether the new address is there to be moved to.
 *
 * Asked before every redirect, because an address being right does not mean
 * anything is answering at it. Someone who installed the game from the old
 * address and opened it on a train would otherwise be sent to a page that
 * cannot load, with the game they could have played left behind — so when
 * this cannot get an answer, nobody is sent anywhere.
 */
export async function reachable(url: string, timeoutMs = 3000): Promise<boolean> {
  try {
    const stop = AbortSignal.timeout(timeoutMs);
    const answer = await fetch(url, { method: 'HEAD', cache: 'no-store', signal: stop });
    return answer.ok;
  } catch {
    // Offline, blocked, or a host that will not say. Either way the page at
    // the other end could not have loaded to take the games in.
    return false;
  }
}

export interface MoveHouse {
  /** The host to leave, matched exactly against `location.hostname`. */
  from: string;
  /** Where to send people, ending in a slash. */
  to: string;
  /** The backup to carry, or null to send nobody's games. */
  carry: () => unknown;
}

/**
 * Send this visit to the game's new address, carrying the saves with it.
 *
 * Returns false — having done nothing — unless this really is the old host
 * and the new one answers, so the same build can be served at both addresses
 * without the new one bouncing visitors back to itself in a loop, and so a
 * development server is left alone.
 */
export async function moveHouse(options: MoveHouse): Promise<boolean> {
  if (window.location.hostname !== options.from) return false;
  if (!(await reachable(options.to))) return false;

  const url = new URL(options.to);
  // A shared deal is named in the query (`?p=3-10`), so it travels verbatim.
  url.search = window.location.search;

  const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  fragment.delete(KEY);
  try {
    const payload = await packGames(options.carry());
    const candidate = new URLSearchParams(fragment);
    candidate.set(KEY, payload);
    const withGames = `${url.origin}${url.pathname}${url.search}#${candidate.toString()}`;
    if (withGames.length <= MAX_LINK) {
      window.location.replace(withGames);
      return true;
    }
    // Too much to carry. Going is still better than staying, and the saves
    // are left where they are rather than lost: they can be exported by hand.
  } catch {
    // Whatever went wrong packing, it is not a reason to strand somebody at
    // an address that is being retired.
  }

  const left = fragment.toString();
  window.location.replace(`${url.origin}${url.pathname}${url.search}${left ? `#${left}` : ''}`);
  return true;
}
