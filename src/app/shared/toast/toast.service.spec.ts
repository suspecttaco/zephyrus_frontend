import { TestBed } from "@angular/core/testing";
import { ToastService, TOAST_EXIT_MS } from "./toast.service";

function setup() {
    return TestBed.inject(ToastService);
}

const messages = (service: ToastService) => service.toasts().map((toast) => toast.message);

describe("ToastService", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it.each([
        ["success", 5000],
        ["info", 5000],
        ["warning", 8000],
        ["error", 8000],
    ] as const)("%s dura %i ms por defecto y sale tras la animación", (variant, duration) => {
        const service = setup();
        service.show({ variant, message: "Hola" });
        expect(service.toasts()[0]?.variant).toBe(variant);
        vi.advanceTimersByTime(duration - 1);
        expect(service.toasts()[0]?.closing).toBe(false);
        vi.advanceTimersByTime(1);
        expect(service.toasts()[0]?.closing).toBe(true);
        vi.advanceTimersByTime(TOAST_EXIT_MS);
        expect(service.toasts()).toEqual([]);
    });

    it("durationMs propio sustituye el valor por defecto", () => {
        const service = setup();
        service.show({ variant: "success", message: "Rápido", durationMs: 1000 });
        vi.advanceTimersByTime(1000 + TOAST_EXIT_MS);
        expect(service.toasts()).toEqual([]);
    });

    it("muestra como máximo 3 y el resto espera en cola FIFO hasta que se libera un lugar", () => {
        const service = setup();
        for (const message of ["a", "b", "c", "d", "e"]) {
            service.show({ variant: "info", message });
        }
        expect(messages(service)).toEqual(["a", "b", "c"]);
        const first = service.toasts()[0];
        service.dismiss(first.id);
        vi.advanceTimersByTime(TOAST_EXIT_MS);
        expect(messages(service)).toEqual(["b", "c", "d"]);
        vi.advanceTimersByTime(5000 + TOAST_EXIT_MS);
        expect(messages(service)).toEqual(["e"]);
    });

    it("un aviso idéntico (variante y mensaje) visible o en cola no se duplica y devuelve el mismo id", () => {
        const service = setup();
        const one = service.show({ variant: "error", message: "Falló" });
        expect(service.show({ variant: "error", message: "Falló" })).toBe(one);
        expect(service.toasts().length).toBe(1);
        service.show({ variant: "info", message: "b" });
        service.show({ variant: "info", message: "c" });
        const queued = service.show({ variant: "info", message: "d" });
        expect(service.show({ variant: "info", message: "d" })).toBe(queued);
        expect(service.show({ variant: "success", message: "Falló" })).not.toBe(one);
        service.dismiss(one);
        vi.advanceTimersByTime(TOAST_EXIT_MS);
        expect(messages(service)).toEqual(["b", "c", "d"]);
    });

    it("pausa y reanuda con el tiempo restante", () => {
        const service = setup();
        const id = service.show({ variant: "success", message: "x" });
        vi.advanceTimersByTime(3000);
        service.pause(id);
        vi.advanceTimersByTime(60_000);
        expect(service.toasts()[0]?.closing).toBe(false);
        service.resume(id);
        vi.advanceTimersByTime(1999);
        expect(service.toasts()[0]?.closing).toBe(false);
        vi.advanceTimersByTime(1);
        expect(service.toasts()[0]?.closing).toBe(true);
    });

    it("dismiss cierra un aviso visible y retira uno en cola sin mostrarlo", () => {
        const service = setup();
        const ids = ["a", "b", "c", "d"].map((message) => service.show({ variant: "info", message }));
        service.dismiss(ids[3] ?? 0);
        service.dismiss(ids[0] ?? 0);
        vi.advanceTimersByTime(TOAST_EXIT_MS);
        expect(messages(service)).toEqual(["b", "c"]);
        service.dismiss(999);
        expect(messages(service)).toEqual(["b", "c"]);
    });

    it("clear vacía visibles y cola y cancela los temporizadores", () => {
        const service = setup();
        for (const message of ["a", "b", "c", "d"]) {
            service.show({ variant: "info", message });
        }
        service.clear();
        expect(service.toasts()).toEqual([]);
        vi.advanceTimersByTime(20_000);
        expect(service.toasts()).toEqual([]);
        service.show({ variant: "info", message: "a" });
        expect(messages(service)).toEqual(["a"]);
    });
});
