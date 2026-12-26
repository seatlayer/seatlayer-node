/**
 * New connections for Node's `fetch`, after one that gave no answer.
 *
 * A kept connection can die without a word. Over HTTP/1.1 a request that gets no
 * answer takes its connection down with it. Over HTTP/2, which `fetch` prefers
 * since Node 26, only the request ends, and every later one waits on the same
 * dead connection. `fetch` cannot close it, but it accepts a `dispatcher`: the
 * object that holds the connections. A copy of the usual one, without HTTP/2,
 * starts with none.
 */
type Dispatcher = NonNullable<NonNullable<Parameters<typeof fetch>[1]>['dispatcher']>;
type AgentConstructor = new (options: object) => Dispatcher;

/** Where Node keeps the dispatcher of `fetch`: since Node 26, and before. */
const GLOBAL_DISPATCHERS = ['undici.globalDispatcher.2', 'undici.globalDispatcher.1'].map((name) => Symbol.for(name));

/** The dispatcher `fetch` uses, when it is a plain agent. A proxy or a mock is there to be used. */
function usualAgent(): object | undefined {
  const dispatchers = GLOBAL_DISPATCHERS.map((key) => (globalThis as Record<symbol, unknown>)[key]);
  return dispatchers.find((one): one is object => (one as object | undefined)?.constructor?.name === 'Agent');
}

/** The settings an agent was made with, so that the copy keeps them. */
function optionsOf(agent: object): object | undefined {
  const key = Object.getOwnPropertySymbols(agent).find((symbol) => symbol.description === 'options');
  return key && (agent as Record<symbol, object>)[key];
}

export class Connections {
  #usual: object | undefined;
  #own: Dispatcher | undefined;

  /** From here on, use other connections than the ones used so far. */
  renew(): void {
    const usual = usualAgent();
    const options = usual && optionsOf(usual);
    if (!options || usual === this.#usual) return;
    this.#own = new (usual.constructor as AgentConstructor)({ ...options, allowH2: false });
    this.#usual = usual;
  }

  /** What `fetch` needs to use them. Nothing after the application replaced the usual ones. */
  get init(): { dispatcher?: Dispatcher } {
    return this.#own && usualAgent() === this.#usual ? { dispatcher: this.#own } : {};
  }
}
