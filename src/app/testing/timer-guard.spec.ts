import { assertTimersRestored, captureRealTimers } from "./timer-guard";

const MESSAGE = /restaura los mocks antes de vi\.useRealTimers/;

describe("timer guard", () => {
    const realSetTimeout = globalThis.setTimeout;

    beforeEach(() => {
        captureRealTimers();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
        globalThis.setTimeout = realSetTimeout;
    });

    it("no lanza ni toca nada con los temporizadores reales", () => {
        expect(() => {
            assertTimersRestored();
        }).not.toThrow();
        expect(globalThis.setTimeout).toBe(realSetTimeout);
    });

    it("no lanza con temporizadores falsos activos", () => {
        vi.useFakeTimers();
        expect(() => {
            assertTimersRestored();
        }).not.toThrow();
    });

    it("detecta el orden restoreAllMocks tras useRealTimers, restaura y falla", async () => {
        vi.useFakeTimers();
        vi.spyOn(globalThis, "setTimeout");
        vi.useRealTimers();
        vi.restoreAllMocks();
        expect(vi.isFakeTimers()).toBe(false);
        expect(globalThis.setTimeout).not.toBe(realSetTimeout);

        expect(() => {
            assertTimersRestored();
        }).toThrow(MESSAGE);

        expect(globalThis.setTimeout).toBe(realSetTimeout);
        const fired = await new Promise<boolean>((resolve) => {
            setTimeout(() => {
                resolve(true);
            }, 0);
        });
        expect(fired).toBe(true);
    });
});
