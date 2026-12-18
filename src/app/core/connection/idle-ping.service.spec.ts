import { DOCUMENT } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { IDLE_MS, PING_STORAGE } from "./connection-model";
import { ConnectionMonitor } from "./connection-monitor.service";
import { IdlePing, PING_STORE } from "./idle-ping.service";

const START = Date.parse("2026-12-18T10:00:00Z");

function memoryStore(): Storage {
    const data = new Map<string, string>();
    return {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => {
            data.set(key, value);
        },
        removeItem: (key: string) => {
            data.delete(key);
        },
        clear: () => {
            data.clear();
        },
        key: () => null,
        length: 0,
    };
}

function setup(store: Storage | null = memoryStore()) {
    const monitor = { ping: vi.fn(), lastAliveAt: 0 };
    TestBed.configureTestingModule({
        providers: [
            { provide: ConnectionMonitor, useValue: monitor },
            { provide: PING_STORE, useValue: store },
        ],
    });
    return { monitor, store, service: TestBed.inject(IdlePing) };
}

function setVisibility(state: "visible" | "hidden"): void {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

const FIRE: Record<string, () => void> = {
    pointerdown: () => document.dispatchEvent(new Event("pointerdown")),
    keydown: () => document.dispatchEvent(new Event("keydown")),
    focus: () => window.dispatchEvent(new Event("focus")),
    visibilitychange: () => document.dispatchEvent(new Event("visibilitychange")),
};

function fire(name: string): void {
    FIRE[name]();
}

describe("IdlePing", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(START);
        setVisibility("visible");
    });

    afterEach(() => {
        TestBed.resetTestingModule();
        vi.useRealTimers();
        vi.restoreAllMocks();
        Reflect.deleteProperty(document, "visibilityState");
    });

    it.each(Object.keys(FIRE))("%s tras 10 min sin actividad lanza un solo ping", (name) => {
        const { monitor } = setup();
        vi.setSystemTime(START + IDLE_MS);
        fire(name);
        expect(monitor.ping).toHaveBeenCalledTimes(1);
    });

    it.each(Object.keys(FIRE))("%s antes de 10 min no lanza ping", (name) => {
        const { monitor } = setup();
        vi.setSystemTime(START + IDLE_MS - 1);
        fire(name);
        expect(monitor.ping).not.toHaveBeenCalled();
    });

    it("visibilitychange a oculto no cuenta como interacción", () => {
        const { monitor } = setup();
        vi.setSystemTime(START + IDLE_MS);
        setVisibility("hidden");
        fire("visibilitychange");
        expect(monitor.ping).not.toHaveBeenCalled();
    });

    it("una ráfaga de eventos tras la inactividad produce un único ping", () => {
        const { monitor } = setup();
        vi.setSystemTime(START + IDLE_MS + 5);
        fire("visibilitychange");
        fire("focus");
        fire("pointerdown");
        fire("keydown");
        expect(monitor.ping).toHaveBeenCalledTimes(1);
    });

    it("cada interacción reinicia los 10 minutos", () => {
        const { monitor } = setup();
        vi.setSystemTime(START + IDLE_MS - 1000);
        fire("pointerdown");
        vi.setSystemTime(START + IDLE_MS + 1000);
        fire("pointerdown");
        expect(monitor.ping).not.toHaveBeenCalled();
    });

    it("una respuesta correcta de la API cuenta como actividad", () => {
        const { monitor } = setup();
        vi.setSystemTime(START + IDLE_MS - 1000);
        monitor.lastAliveAt = Date.now();
        vi.setSystemTime(START + IDLE_MS + 1000);
        fire("pointerdown");
        expect(monitor.ping).not.toHaveBeenCalled();
    });

    it("el tope de 10 min se comparte por almacenamiento entre pestañas", () => {
        const { monitor, store } = setup();
        const otherTab = TestBed.runInInjectionContext(() => new IdlePing());
        vi.setSystemTime(START + IDLE_MS);
        fire("pointerdown");
        expect(monitor.ping).toHaveBeenCalledTimes(1);
        expect(store?.getItem(PING_STORAGE)).toBe(String(START + IDLE_MS));
        expect(otherTab).toBeInstanceOf(IdlePing);
    });

    it("con un ping reciente de otra pestaña no se repite aunque haya pasado la inactividad local", () => {
        const store = memoryStore();
        store.setItem(PING_STORAGE, String(START + IDLE_MS - 1000));
        const { monitor } = setup(store);
        vi.setSystemTime(START + IDLE_MS);
        fire("keydown");
        expect(monitor.ping).not.toHaveBeenCalled();
    });

    it("pasados otros 10 min vuelve a permitirse un ping", () => {
        const { monitor } = setup();
        vi.setSystemTime(START + IDLE_MS);
        fire("pointerdown");
        vi.setSystemTime(START + IDLE_MS * 2 - 1);
        fire("pointerdown");
        expect(monitor.ping).toHaveBeenCalledTimes(1);
        vi.setSystemTime(START + IDLE_MS * 3);
        fire("pointerdown");
        expect(monitor.ping).toHaveBeenCalledTimes(2);
    });

    it("sin almacenamiento el tope queda en memoria", () => {
        const { monitor } = setup(null);
        vi.setSystemTime(START + IDLE_MS);
        fire("pointerdown");
        vi.setSystemTime(START + IDLE_MS + 1000);
        fire("keydown");
        expect(monitor.ping).toHaveBeenCalledTimes(1);
    });

    it("un almacenamiento que lanza no rompe el ping ni el tope en memoria", () => {
        const broken = {
            getItem: () => {
                throw new Error("bloqueado");
            },
            setItem: () => {
                throw new Error("bloqueado");
            },
        } as unknown as Storage;
        const { monitor } = setup(broken);
        vi.setSystemTime(START + IDLE_MS);
        fire("pointerdown");
        fire("keydown");
        expect(monitor.ping).toHaveBeenCalledTimes(1);
    });

    it("no crea temporizadores en reposo ni al registrar eventos", () => {
        const interval = vi.spyOn(globalThis, "setInterval");
        const timeout = vi.spyOn(globalThis, "setTimeout");
        setup();
        fire("pointerdown");
        vi.advanceTimersByTime(3_600_000);
        expect(interval).not.toHaveBeenCalled();
        expect(timeout).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it("registra los oyentes como pasivos", () => {
        const onDocument = vi.spyOn(document, "addEventListener");
        const onWindow = vi.spyOn(window, "addEventListener");
        setup();
        const registered = [...onDocument.mock.calls, ...onWindow.mock.calls].filter(([type]) =>
            ["pointerdown", "keydown", "visibilitychange", "focus"].includes(type),
        );
        expect(registered.map(([type]) => type).sort()).toEqual([
            "focus",
            "keydown",
            "pointerdown",
            "visibilitychange",
        ]);
        for (const [, , options] of registered) {
            expect(options).toEqual({ passive: true });
        }
    });

    it("al destruir el servicio retira los oyentes", () => {
        const { monitor } = setup();
        const removed = vi.spyOn(document, "removeEventListener");
        TestBed.resetTestingModule();
        expect(removed.mock.calls.map(([type]) => type).sort()).toEqual(
            expect.arrayContaining(["keydown", "pointerdown", "visibilitychange"]),
        );
        vi.setSystemTime(START + IDLE_MS);
        fire("pointerdown");
        expect(monitor.ping).not.toHaveBeenCalled();
    });

    it("usa el DOCUMENT inyectado", () => {
        setup();
        expect(TestBed.inject(DOCUMENT)).toBe(document);
    });
});
