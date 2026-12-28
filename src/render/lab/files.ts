/** What `npm run art` writes about the files of the lab, in public/models/lab.json. */
export interface LabList {
  /** Changes with every file, so that a browser never mixes old and new ones. */
  readonly version: string;
  /** Bytes of every file. */
  readonly files: Readonly<Record<string, number>>;
  readonly shared: Readonly<Record<string, { readonly bytes: number; readonly files: readonly string[] }>>;
  readonly light: { readonly files: Readonly<Record<string, number>>; readonly scale: number; readonly intensity: number };
}

const FOLDER = `${import.meta.env.BASE_URL}models/`;
/** After so many seconds without a single byte, a file counts as lost. */
const PATIENCE = 20;

export async function readList(signal: AbortSignal): Promise<LabList> {
  const response = await fetch(`${FOLDER}lab.json`, { signal, cache: "no-cache" });
  if (!response.ok) throw new Error(`lab.json: ${response.status}`);
  return (await response.json()) as LabList;
}

/** Fetches files and counts the bytes as they come in, so that the progress is a real one. */
export class Download {
  readonly #list: LabList;
  readonly #signal: AbortSignal;
  readonly #onBytes: (count: number) => void;

  constructor(list: LabList, signal: AbortSignal, onBytes: (count: number) => void) {
    this.#list = list;
    this.#signal = signal;
    this.#onBytes = onBytes;
  }

  async get(path: string, bytes: number): Promise<ArrayBuffer> {
    const lost = new AbortController();
    const signal = AbortSignal.any([this.#signal, lost.signal]);
    let clock = 0;
    const wait = () => {
      clearTimeout(clock);
      clock = window.setTimeout(() => lost.abort(new Error(`${path} does not arrive`)), PATIENCE * 1000);
    };
    wait();
    try {
      const response = await fetch(`${FOLDER}${path}?v=${this.#list.version}`, { signal });
      if (!response.ok || !response.body) throw new Error(`${path}: ${response.status}`);
      const file = new Uint8Array(bytes);
      let size = 0;
      const reader = response.body.getReader();
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        wait();
        // Some servers answer with a page of text instead of an error.
        if (size + part.value.length > bytes) throw new Error(`${path} is longer than expected`);
        file.set(part.value, size);
        size += part.value.length;
        this.#onBytes(part.value.length);
      }
      if (size !== bytes) throw new Error(`${path} has ${size} bytes, expected ${bytes}`);
      return file.buffer;
    } finally {
      clearTimeout(clock);
    }
  }
}
