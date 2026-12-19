import { vi } from "vitest";

const KEY = Symbol.for("zephyrus.realTimers");

const NAMES = [
    "setTimeout",
    "setInterval",
    "clearTimeout",
    "clearInterval",
    "requestAnimationFrame",
    "cancelAnimationFrame",
] as const;

type Originals = Record<(typeof NAMES)[number], unknown>;

const store = globalThis as unknown as { [KEY]?: Originals };

// El setup corre por archivo y, con `isolate: false`, comparten globalThis: solo
// se capturan los originales la primera vez para no guardar uno ya falso.
export function captureRealTimers(): void {
    store[KEY] ??= Object.fromEntries(
        NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
    ) as Originals;
}

export function assertTimersRestored(): void {
    const originals = store[KEY];
    if (!originals || vi.isFakeTimers()) {
        return;
    }
    const target = globalThis as Record<string, unknown>;
    const leaked = NAMES.filter((name) => target[name] !== originals[name]);
    if (leaked.length === 0) {
        return;
    }
    for (const name of leaked) {
        target[name] = originals[name];
    }
    throw new Error(
        `Un espía o un temporizador falso quedó instalado (${leaked.join(", ")}): restaura los mocks antes de vi.useRealTimers().`,
    );
}
