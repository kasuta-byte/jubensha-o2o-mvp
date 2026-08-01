import { createSeedState } from "./seed.js";
import type { RuntimeState } from "./types.js";

function cloneState(state: RuntimeState): RuntimeState {
  return structuredClone(state);
}

export interface StateStore {
  load(): Promise<RuntimeState>;
  save(nextState: RuntimeState): Promise<void>;
  close?(): Promise<void>;
}

export class InMemoryStateStore implements StateStore {
  private state: RuntimeState;

  constructor(initialState: RuntimeState = createSeedState()) {
    this.state = cloneState(initialState);
  }

  async load(): Promise<RuntimeState> {
    return cloneState(this.state);
  }

  async save(nextState: RuntimeState): Promise<void> {
    this.state = cloneState(nextState);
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
