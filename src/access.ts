// Who may use the web interface: slows down those who try passwords, and turns away web pages
// from elsewhere while there is no password.
import { isIP } from 'node:net';

/** A shorter password can be found by trying. Counts where a new one is set. */
export const shortestPassword = 12;

/** So many wrong passwords may come one after the other from an address. */
const atOnce = 10;
/** After that, there is another attempt every so many seconds. */
const pause = 10;
/** More addresses are not remembered, so that nobody can fill the memory. */
const mostAddresses = 10_000;

interface Attempts {
  left: number;
  /** When `left` was right, in seconds since 1970. */
  time: number;
  /** The last wrong password as a hash. */
  last: string;
}

/** An IPv4 address, or the network of an IPv6 one, in which a device has as many as it likes. */
function placeOf(address: string): string {
  const v4 = /^::ffff:(\d+(?:\.\d+){3})$/i.exec(address)?.[1];
  if (v4 || isIP(address) !== 6) return v4 ?? address;
  const [head = '', tail] = (address.split('%')[0] ?? '').split('::');
  const [before, after] = [head, tail ?? ''].map((part) => part.split(':').filter(Boolean));
  const zeros = Array<string>(tail === undefined ? 0 : 8 - before!.length - after!.length);
  return `${[...before!, ...zeros.fill('0'), ...after!].slice(0, 4).join(':')}::/64`;
}

/** Counts wrong passwords by address. */
export class Guard {
  readonly #log: (message: string) => void;
  readonly #attempts = new Map<string, Attempts>();

  constructor(log: (message: string) => void = () => {}) {
    this.#log = log;
  }

  /** For how many seconds no password from an address is looked at, not even the right one. */
  waitFor(address: string, now: number): number {
    const one = this.#current(placeOf(address), now);
    return one && one.left < 1 ? Math.ceil((1 - one.left) * pause) : 0;
  }

  /** @param hash of the password; the same one again, as by an open page, tells nobody anything */
  wrong(address: string, hash: string, now: number): void {
    const place = placeOf(address);
    const one = this.#current(place, now) ?? { left: atOnce, time: now, last: '' };
    if (one.last === hash) return;
    this.#attempts.delete(place);
    if (this.#attempts.size >= mostAddresses)
      this.#attempts.delete(this.#attempts.keys().next().value!);
    const left = one.left - 1;
    this.#attempts.set(place, { left, time: now, last: hash });
    this.#log(
      `Web interface: wrong password from ${address}` +
        (left < 1 ? `, the next one is looked at in ${this.waitFor(address, now)} seconds` : ''),
    );
  }

  #current(place: string, now: number): Attempts | undefined {
    const one = this.#attempts.get(place);
    if (!one) return undefined;
    const left = Math.min(atOnce, one.left + Math.max(0, now - one.time) / pause);
    return { ...one, left, time: now };
  }
}

const atHome =
  /\.(?:lan|local|home|internal|intranet|localdomain|localhost|test|home\.arpa|fritz\.box)$/;

/**
 * Whether a request is for a name that only the home network knows. A web page from elsewhere
 * can have its own domain lead here, and could then read everything if there is no password.
 */
export function isHomeName(host: string | undefined): boolean {
  if (host === undefined) return true; // No browser leaves it out.
  const name = host
    .toLowerCase()
    .replace(/:\d*$/, '')
    .replace(/^\[(.*)\]$/, '$1')
    .replace(/\.$/, '');
  return isIP(name) !== 0 || /^[a-z0-9_-]+$/.test(name) || atHome.test(name);
}
