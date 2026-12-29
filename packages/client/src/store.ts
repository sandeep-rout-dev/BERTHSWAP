/** Where a device keeps things. The website will use IndexedDB and the mobile app its own storage. */
export interface Store {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}
export class MemoryStore implements Store {
  readonly #all = new Map<string, string>();
  async get(key: string) { const v = this.#all.get(key); return v === undefined ? undefined : JSON.parse(v); }
  async set(key: string, value: unknown) { this.#all.set(key, JSON.stringify(value)); }
  async delete(key: string) { this.#all.delete(key); }
  async keys() { return [...this.#all.keys()]; }
}
