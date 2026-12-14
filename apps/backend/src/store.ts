import { createSeedState } from "./seed.js";
import type { RuntimeState } from "./types.js";

function cloneState(state: RuntimeState): RuntimeState {
  return structuredClone(state);
}

export interface StateStore {
  load(): Promise<RuntimeState>;
  save(nextState: RuntimeState): Promise<void>;
  mutate?<T>(action: (state: RuntimeState) => T | Promise<T>): Promise<T>;
  close?(): Promise<void>;
}

export class InMemoryStateStore implements StateStore {
  private state: RuntimeState;
  private writes: Promise<unknown> = Promise.resolve();

  constructor(initialState: RuntimeState = createSeedState()) {
    this.state = cloneState(initialState);
  }

  async load(): Promise<RuntimeState> {
    return cloneState(this.state);
  }

  async save(nextState: RuntimeState): Promise<void> {
    this.state = cloneState(nextState);
  }

  mutate<T>(action: (state: RuntimeState) => T | Promise<T>): Promise<T> {
    const next = this.writes.then(async () => {
      const state = cloneState(this.state);
      const result = await action(state);
      this.state = cloneState(state);
      return result;
    });
    this.writes = next.catch(() => undefined);
    return next;
  }
}

export class InMemoryStore {
  private state: RuntimeState;

  constructor(initialState: RuntimeState = createSeedState()) {
    this.state = cloneState(initialState);
  }

  read(): RuntimeState {
    return this.state;
  }

  write(nextState: RuntimeState) {
    this.state = nextState;
  }
}
