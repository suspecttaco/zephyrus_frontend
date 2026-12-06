import { DestroyRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { formatCountdown, LoginLockout } from "./login-lockout";

function setup() {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T12:00:00Z"));
    return TestBed.runInInjectionContext(() => new LoginLockout(TestBed.inject(DestroyRef)));
}

describe("LoginLockout", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("cuenta desde Retry-After, deshabilita y anuncia el tiempo total al empezar", () => {
        const lockout = setup();
        expect(lockout.active()).toBe(false);
        lockout.start(90);
        expect(lockout.active()).toBe(true);
        expect(lockout.remaining()).toBe(90);
        expect(lockout.clock()).toBe("01:30");
        expect(lockout.announcement()).toBe("Vuelve a intentarlo en 01:30.");
    });

    it("la cuenta baja con el reloj, no con los ticks, y no re-anuncia cada segundo", () => {
        const lockout = setup();
        lockout.start(10);
        vi.advanceTimersByTime(3000);
        expect(lockout.remaining()).toBe(7);
        expect(lockout.clock()).toBe("00:07");
        expect(lockout.announcement()).toBe("Vuelve a intentarlo en 00:10.");
    });

    it("se levanta al llegar a 0 y anuncia que ya se puede reintentar", () => {
        const lockout = setup();
        lockout.start(2);
        vi.advanceTimersByTime(1999);
        expect(lockout.active()).toBe(true);
        vi.advanceTimersByTime(1);
        expect(lockout.active()).toBe(false);
        expect(lockout.remaining()).toBe(0);
        expect(lockout.announcement()).toBe("Ya puedes intentarlo de nuevo.");
        expect(vi.getTimerCount()).toBe(0);
    });

    it("recupera el tiempo perdido si el navegador retrasa el temporizador", () => {
        const lockout = setup();
        lockout.start(30);
        vi.setSystemTime(Date.now() + 20_000);
        vi.advanceTimersByTime(250);
        expect(lockout.remaining()).toBe(10);
    });

    it("cancel() quita el bloqueo y limpia el anuncio", () => {
        const lockout = setup();
        lockout.start(30);
        lockout.cancel();
        expect(lockout.active()).toBe(false);
        expect(lockout.announcement()).toBe("");
        expect(vi.getTimerCount()).toBe(0);
    });

    it("un nuevo start() reemplaza la cuenta anterior", () => {
        const lockout = setup();
        lockout.start(30);
        lockout.start(5);
        expect(lockout.remaining()).toBe(5);
        expect(vi.getTimerCount()).toBe(1);
    });

    it("limpia el intervalo al destruirse", () => {
        vi.useFakeTimers();
        const callbacks: (() => void)[] = [];
        const destroyRef = { onDestroy: (fn: () => void) => callbacks.push(fn) } as unknown as DestroyRef;
        const lockout = new LoginLockout(destroyRef);
        lockout.start(30);
        expect(vi.getTimerCount()).toBe(1);
        callbacks.forEach((fn) => {
            fn();
        });
        expect(vi.getTimerCount()).toBe(0);
    });

    it("formatea mm:ss", () => {
        expect(formatCountdown(0)).toBe("00:00");
        expect(formatCountdown(59)).toBe("00:59");
        expect(formatCountdown(900)).toBe("15:00");
        expect(formatCountdown(3725)).toBe("62:05");
    });
});
