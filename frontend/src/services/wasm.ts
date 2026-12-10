// Typed interface to the C++ engine compiled by Emscripten (see game-engine/).
export interface Engine {
  add(a: number, b: number): number;
  version(): string;
}

interface EngineModule {
  cwrap(name: string, ret: string, args: string[]): (...a: number[]) => never;
  UTF8ToString(ptr: number): string;
}

export async function loadEngine(): Promise<Engine> {
  const url = '/wasm/engine.js';
  const factory = (await import(/* @vite-ignore */ url)).default as () => Promise<EngineModule>;
  const m = await factory();
  const add = m.cwrap('sh_engine_add', 'number', ['number', 'number']) as unknown as (a: number, b: number) => number;
  const ver = m.cwrap('sh_engine_version', 'number', []) as unknown as () => number;
  return { add, version: () => m.UTF8ToString(ver()) };
}
