/**
 * One WebAuthn ceremony at a time, for the passkey offered in the e-mail field (conditional
 * mediation) and the explicit « Utiliser une clé d’accès » link.
 *
 * Better Auth keeps ONE challenge cookie per browser, and SimpleWebAuthn ONE live ceremony (each
 * new one aborts the previous through its own singleton, which this app does not import). The
 * only race left is the options request: a run whose options are still in flight would overwrite
 * the next run's challenge cookie, or start its ceremony after it and abort it. So a new run waits
 * while the previous one may still be fetching its options (it has not settled and started less
 * than `optionsWindowMs` ago); past that, the previous run is waiting in the browser and the new
 * ceremony aborts it.
 */

export const SUPERSEDED: unique symbol = Symbol("passkey-ceremony-superseded");

interface CeremonyRun {
  /** Null while the run waits for the one before it. */
  startedAt: number | null;
  settled: boolean;
  done: Promise<unknown>;
}

interface CeremonyQueueOptions {
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Longer than an options round trip: one GET to the auth API. */
  optionsWindowMs?: number;
  pollMs?: number;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const createPasskeyCeremonyQueue = ({
  now = Date.now,
  sleep = wait,
  optionsWindowMs = 1_000,
  pollMs = 50,
}: CeremonyQueueOptions = {}) => {
  let current: symbol | null = null;
  let previous: CeremonyRun | null = null;

  const mayStillFetchOptions = (run: CeremonyRun) =>
    !run.settled && (run.startedAt === null || now() - run.startedAt < optionsWindowMs);

  const run = <T>(start: () => Promise<T>) => {
    const token = Symbol("passkey-ceremony");
    current = token;
    const before = previous;
    const entry: CeremonyRun = { startedAt: null, settled: false, done: Promise.resolve() };
    const result = (async (): Promise<T | typeof SUPERSEDED> => {
      while (before && mayStillFetchOptions(before)) {
        await Promise.race([before.done, sleep(pollMs)]);
      }
      if (current !== token) return SUPERSEDED;
      entry.startedAt = now();
      return start();
    })();
    entry.done = result.then(
      () => {
        entry.settled = true;
      },
      () => {
        entry.settled = true;
      },
    );
    previous = entry;
    return { token, result };
  };

  /**
   * Forget a run: if it is still waiting, it never starts. A ceremony already in the browser
   * cannot be aborted from here; the next one aborts it, or leaving the page does.
   */
  const cancel = (token: symbol): void => {
    if (current === token) current = null;
  };

  return { run, cancel };
};

const queue = createPasskeyCeremonyQueue();

export const runPasskeyCeremony = queue.run;
export const cancelPasskeyRun = queue.cancel;

/** Whether the browser can offer passkeys in an input's autofill (conditional mediation). */
export const passkeyAutofillAvailable = async (): Promise<boolean> => {
  try {
    return (await globalThis.PublicKeyCredential?.isConditionalMediationAvailable?.()) === true;
  } catch {
    return false;
  }
};
