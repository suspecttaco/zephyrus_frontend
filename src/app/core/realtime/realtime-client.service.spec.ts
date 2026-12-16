import { DOCUMENT } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { signal } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { UnreadCountService } from "../notifications/unread-count.service";
import { frame, READY_FRAME, REAL_MESSAGES, withId } from "./realtime-fixtures";
import { REALTIME_RANDOM, RealtimeClient, WEBSOCKET_FACTORY } from "./realtime-client.service";
import type { RealtimeMessage } from "./realtime-model";

class FakeSocket {
    static all: FakeSocket[] = [];
    onmessage: ((event: MessageEvent) => void) | null = null;
    onclose: ((event: CloseEvent) => void) | null = null;
    closedWith: number | null = null;

    constructor(
        readonly url: string,
        readonly protocols: string[],
    ) {
        FakeSocket.all.push(this);
    }

    close(code?: number): void {
        this.closedWith = code ?? 1005;
    }

    receive(data: unknown): void {
        this.onmessage?.({ data } as MessageEvent);
    }

    serverClose(code: number): void {
        this.onclose?.({ code } as CloseEvent);
    }
}

const last = () => FakeSocket.all[FakeSocket.all.length - 1];
const open = () => FakeSocket.all.filter((socket) => socket.closedWith === null);

function setVisibility(state: "visible" | "hidden"): void {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    document.dispatchEvent(new Event("visibilitychange"));
}

function setup(options: { random?: number; factory?: (url: string, protocols: string[]) => WebSocket } = {}) {
    FakeSocket.all = [];
    const token = signal<string | null>("tok-1");
    const unread = { refresh: vi.fn(() => Promise.resolve()) };
    TestBed.configureTestingModule({
        providers: [
            { provide: AuthService, useValue: { accessToken: () => token() } },
            { provide: UnreadCountService, useValue: unread },
            { provide: REALTIME_RANDOM, useValue: () => options.random ?? 0.5 },
            {
                provide: WEBSOCKET_FACTORY,
                useValue: options.factory ?? ((url: string, protocols: string[]) => new FakeSocket(url, protocols)),
            },
        ],
    });
    const client = TestBed.inject(RealtimeClient);
    const received: RealtimeMessage[] = [];
    client.messages$.subscribe((message) => received.push(message));
    const resynced = vi.fn();
    client.resynced$.subscribe(resynced);
    return { client, token, unread, received, resynced };
}

describe("RealtimeClient", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        Reflect.deleteProperty(document, "visibilityState");
        vi.useRealTimers();
    });

    it("abre una sola conexión con la URL del origen y el token solo en el subprotocolo", () => {
        const { client } = setup();
        expect(client.status()).toBe("idle");
        client.start();
        client.start();
        expect(FakeSocket.all).toHaveLength(1);
        expect(last().url).toBe(`ws://${document.location.host}/api/v1/ws`);
        expect(last().protocols).toEqual(["bearer", "tok-1"]);
        expect(last().url).not.toContain("tok-1");
        client.stop();
    });

    it("usa wss bajo HTTPS", () => {
        FakeSocket.all = [];
        TestBed.configureTestingModule({
            providers: [
                { provide: AuthService, useValue: { accessToken: () => "t" } },
                {
                    provide: DOCUMENT,
                    useValue: {
                        location: { protocol: "https:", host: "app.zephyrus.test" },
                        visibilityState: "visible",
                        defaultView: null,
                        addEventListener: () => undefined,
                        removeEventListener: () => undefined,
                    },
                },
                { provide: WEBSOCKET_FACTORY, useValue: (url: string, p: string[]) => new FakeSocket(url, p) },
            ],
        });
        TestBed.inject(RealtimeClient).start();
        expect(last().url).toBe("wss://app.zephyrus.test/api/v1/ws");
        TestBed.inject(RealtimeClient).stop();
    });

    it("pasa de connecting a live solo al recibir connection.ready", () => {
        const { client } = setup();
        client.start();
        expect(client.status()).toBe("connecting");
        last().receive(frame(REAL_MESSAGES.balanceChanged));
        expect(client.status()).toBe("connecting");
        last().receive(READY_FRAME);
        expect(client.status()).toBe("live");
        client.stop();
    });

    it("no abre conexión sin sesión y la abre cuando aparece el token", () => {
        const { client, token } = setup();
        token.set(null);
        client.start();
        expect(FakeSocket.all).toHaveLength(0);
        expect(client.status()).toBe("idle");
        token.set("tok-9");
        TestBed.tick();
        expect(last().protocols).toEqual(["bearer", "tok-9"]);
        client.stop();
    });

    it("renovaciones sucesivas del token dejan una sola conexión abierta con el token vigente", () => {
        const { client, token } = setup();
        client.start();
        last().receive(READY_FRAME);
        for (const next of ["tok-2", "tok-3", "tok-4"]) {
            token.set(next);
            TestBed.tick();
        }
        expect(FakeSocket.all).toHaveLength(4);
        expect(open()).toHaveLength(1);
        expect(open()[0]?.protocols).toEqual(["bearer", "tok-4"]);
        expect(FakeSocket.all.slice(0, 3).map((socket) => socket.closedWith)).toEqual([1000, 1000, 1000]);
        client.stop();
    });

    it("al cerrar la sesión cierra con 1000 y queda en idle sin reconectar", () => {
        const { client, token } = setup();
        client.start();
        last().receive(READY_FRAME);
        token.set(null);
        TestBed.tick();
        expect(last().closedWith).toBe(1000);
        expect(client.status()).toBe("idle");
        vi.advanceTimersByTime(60_000);
        expect(FakeSocket.all).toHaveLength(1);
        client.stop();
    });

    it("stop cierra con 1000, no deja temporizadores y no reconecta", () => {
        const { client } = setup();
        const baseline = vi.getTimerCount();
        client.start();
        last().serverClose(1006);
        expect(vi.getTimerCount()).toBeGreaterThan(baseline);
        client.stop();
        expect(client.status()).toBe("idle");
        vi.advanceTimersByTime(120_000);
        expect(FakeSocket.all).toHaveLength(1);
        expect(vi.getTimerCount()).toBe(baseline);

        TestBed.resetTestingModule();
        const again = setup();
        again.client.start();
        again.client.stop();
        expect(last().closedWith).toBe(1000);
        const sockets = FakeSocket.all.length;
        vi.advanceTimersByTime(120_000);
        expect(FakeSocket.all).toHaveLength(sockets);
    });

    it("tras un cierre inesperado reconecta con espera 1-2-4-8-16-30-30 s", () => {
        const { client } = setup();
        client.start();
        const waits = [1000, 2000, 4000, 8000, 16_000, 30_000, 30_000];
        for (const [index, wait] of waits.entries()) {
            last().serverClose(1006);
            expect(client.status()).toBe("reconnecting");
            vi.advanceTimersByTime(wait - 1);
            expect(FakeSocket.all).toHaveLength(index + 1);
            vi.advanceTimersByTime(1);
            expect(FakeSocket.all).toHaveLength(index + 2);
        }
        client.stop();
    });

    it("la variación acota la espera entre 80 % y 120 %", () => {
        const low = setup({ random: 0 });
        low.client.start();
        last().serverClose(1006);
        vi.advanceTimersByTime(799);
        expect(FakeSocket.all).toHaveLength(1);
        vi.advanceTimersByTime(1);
        expect(FakeSocket.all).toHaveLength(2);
        low.client.stop();
        TestBed.resetTestingModule();

        const high = setup({ random: 1 });
        high.client.start();
        last().serverClose(1006);
        vi.advanceTimersByTime(1199);
        expect(FakeSocket.all).toHaveLength(1);
        vi.advanceTimersByTime(1);
        expect(FakeSocket.all).toHaveLength(2);
        high.client.stop();
    });

    it("connection.ready reinicia la espera y emite resynced solo desde la segunda conexión", () => {
        const { client, resynced } = setup();
        client.start();
        last().serverClose(1006);
        vi.advanceTimersByTime(1000);
        last().serverClose(1006);
        vi.advanceTimersByTime(2000);
        expect(resynced).not.toHaveBeenCalled();
        last().receive(READY_FRAME);
        expect(client.status()).toBe("live");
        expect(resynced).not.toHaveBeenCalled();
        last().serverClose(1006);
        vi.advanceTimersByTime(999);
        expect(FakeSocket.all).toHaveLength(3);
        vi.advanceTimersByTime(1);
        expect(FakeSocket.all).toHaveLength(4);
        last().receive(READY_FRAME);
        expect(resynced).toHaveBeenCalledTimes(1);
        client.stop();
    });

    it("sin connection.ready en 10 s cierra la conexión y reintenta", () => {
        const { client } = setup();
        client.start();
        vi.advanceTimersByTime(9999);
        expect(FakeSocket.all[0]?.closedWith).toBeNull();
        vi.advanceTimersByTime(1);
        expect(FakeSocket.all[0]?.closedWith).toBe(1000);
        expect(client.status()).toBe("reconnecting");
        vi.advanceTimersByTime(1000);
        expect(FakeSocket.all).toHaveLength(2);
        client.stop();
    });

    it("4401 con un token ya cambiado reconecta de inmediato con el vigente", () => {
        const { client, token, unread } = setup();
        client.start();
        last().receive(READY_FRAME);
        token.set("tok-2");
        last().serverClose(4401);
        expect(FakeSocket.all).toHaveLength(2);
        expect(last().protocols).toEqual(["bearer", "tok-2"]);
        expect(unread.refresh).not.toHaveBeenCalled();
        client.stop();
    });

    it("4401 con el mismo token provoca una petición autenticada y un solo reintento sin espera", async () => {
        const { client, unread } = setup();
        client.start();
        last().receive(READY_FRAME);
        last().serverClose(4401);
        expect(unread.refresh).toHaveBeenCalledTimes(1);
        expect(unread.refresh).toHaveBeenCalledWith({ quiet: true });
        await Promise.resolve();
        await Promise.resolve();
        expect(FakeSocket.all).toHaveLength(2);
        last().serverClose(4401);
        expect(unread.refresh).toHaveBeenCalledTimes(1);
        expect(FakeSocket.all).toHaveLength(2);
        vi.advanceTimersByTime(1000);
        expect(FakeSocket.all).toHaveLength(3);
        client.stop();
    });

    it("1013 espera al menos 5 s", () => {
        const { client } = setup({ random: 0 });
        client.start();
        last().serverClose(1013);
        vi.advanceTimersByTime(4999);
        expect(FakeSocket.all).toHaveLength(1);
        vi.advanceTimersByTime(1);
        expect(FakeSocket.all).toHaveLength(2);
        client.stop();
    });

    it("con la pestaña oculta y la conexión caída no reintenta hasta volver a ser visible", () => {
        const { client } = setup();
        client.start();
        last().receive(READY_FRAME);
        setVisibility("hidden");
        last().serverClose(1006);
        expect(client.status()).toBe("paused");
        vi.advanceTimersByTime(120_000);
        expect(FakeSocket.all).toHaveLength(1);
        setVisibility("visible");
        expect(FakeSocket.all).toHaveLength(2);
        client.stop();
    });

    it("con el evento online reintenta de inmediato y offline solo informa", () => {
        const { client } = setup();
        client.start();
        last().receive(READY_FRAME);
        last().serverClose(1006);
        window.dispatchEvent(new Event("offline"));
        expect(client.status()).toBe("reconnecting");
        expect(FakeSocket.all).toHaveLength(1);
        window.dispatchEvent(new Event("online"));
        expect(FakeSocket.all).toHaveLength(2);
        client.stop();
    });

    it("volver tras 60 s oculta con la conexión abierta pide una resincronización", () => {
        const { client, resynced } = setup();
        client.start();
        last().receive(READY_FRAME);
        setVisibility("hidden");
        vi.advanceTimersByTime(30_000);
        setVisibility("visible");
        expect(resynced).not.toHaveBeenCalled();
        setVisibility("hidden");
        vi.advanceTimersByTime(61_000);
        setVisibility("visible");
        expect(resynced).toHaveBeenCalledTimes(1);
        expect(FakeSocket.all).toHaveLength(1);
        client.stop();
    });

    it("sin WebSocket en el navegador queda en paused sin error ni reintentos", () => {
        const { client } = setup({
            factory: () => {
                throw new Error("WebSocket no disponible");
            },
        });
        expect(() => {
            client.start();
        }).not.toThrow();
        expect(client.status()).toBe("paused");
        vi.advanceTimersByTime(120_000);
        expect(client.status()).toBe("paused");
        client.stop();
    });

    it("entrega los mensajes válidos y deduplica por tipo e id", () => {
        const { client, received } = setup();
        client.start();
        last().receive(READY_FRAME);
        last().receive(frame(REAL_MESSAGES.expenseCreated));
        last().receive(frame(REAL_MESSAGES.balanceChanged));
        last().receive(frame(REAL_MESSAGES.expenseCreated));
        last().receive(frame(REAL_MESSAGES.balanceChanged));
        expect(received.map((message) => message.type)).toEqual(["expense.created", "balance.changed"]);
        client.stop();
    });

    it("el anillo de deduplicación guarda los últimos 200", () => {
        const { client, received } = setup();
        client.start();
        last().receive(READY_FRAME);
        const ids = Array.from({ length: 201 }, (_, index) => `id-${String(index)}`);
        for (const id of ids) {
            last().receive(frame(withId(REAL_MESSAGES.balanceChanged, id)));
        }
        expect(received).toHaveLength(201);
        last().receive(frame(withId(REAL_MESSAGES.balanceChanged, "id-200")));
        expect(received).toHaveLength(201);
        last().receive(frame(withId(REAL_MESSAGES.balanceChanged, "id-0")));
        expect(received).toHaveLength(202);
        client.stop();
    });

    it("ignora lo inválido, lo desconocido y lo binario sin cerrar ni cambiar el estado", () => {
        const { client, received } = setup();
        client.start();
        last().receive(READY_FRAME);
        for (const bad of ["{roto", "42", frame({ type: "notification.created", id: "x" }), new ArrayBuffer(4)]) {
            last().receive(bad);
        }
        expect(received).toHaveLength(0);
        expect(last().closedWith).toBeNull();
        expect(client.status()).toBe("live");
        client.stop();
    });

    it("descarta lo que llega por un socket que ya se reemplazó", () => {
        const { client, token, received } = setup();
        client.start();
        const stale = last();
        token.set("tok-2");
        TestBed.tick();
        stale.receive(frame(REAL_MESSAGES.balanceChanged));
        stale.serverClose(1006);
        expect(received).toHaveLength(0);
        last().receive(READY_FRAME);
        vi.advanceTimersByTime(60_000);
        expect(open()).toHaveLength(1);
        expect(FakeSocket.all).toHaveLength(2);
        client.stop();
    });

    it("al cerrar la sesión el anillo se vacía: el mismo mensaje se entrega tras volver a iniciar", () => {
        const { client, token, received } = setup();
        client.start();
        last().receive(READY_FRAME);
        last().receive(frame(REAL_MESSAGES.balanceChanged));
        token.set(null);
        TestBed.tick();
        token.set("tok-5");
        TestBed.tick();
        last().receive(READY_FRAME);
        last().receive(frame(REAL_MESSAGES.balanceChanged));
        expect(received).toHaveLength(2);
        client.stop();
    });
});
