import { TestBed } from "@angular/core/testing";
import { AuthChannel } from "./auth-channel";

class FakeChannel {
    static instances: FakeChannel[] = [];
    readonly posted: unknown[] = [];
    closed = false;
    private listener: ((event: MessageEvent<unknown>) => void) | null = null;

    constructor(readonly name: string) {
        FakeChannel.instances.push(this);
    }

    addEventListener(_type: string, listener: (event: MessageEvent<unknown>) => void) {
        this.listener = listener;
    }

    postMessage(message: unknown) {
        this.posted.push(message);
    }

    close() {
        this.closed = true;
    }

    receive(data: unknown) {
        this.listener?.({ data } as MessageEvent<unknown>);
    }
}

describe("AuthChannel", () => {
    beforeEach(() => {
        FakeChannel.instances = [];
        vi.stubGlobal("BroadcastChannel", FakeChannel);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("abre el canal zx-auth y publica solo { type: 'logout' }", () => {
        const channel = TestBed.inject(AuthChannel);
        channel.postLogout();
        expect(FakeChannel.instances[0]?.name).toBe("zx-auth");
        expect(FakeChannel.instances[0]?.posted).toEqual([{ type: "logout" }]);
    });

    it("avisa a los suscriptores cuando llega logout", () => {
        const channel = TestBed.inject(AuthChannel);
        const handler = vi.fn();
        channel.onLogout(handler);
        FakeChannel.instances[0]?.receive({ type: "logout" });
        expect(handler).toHaveBeenCalledTimes(1);
    });

    it.each([null, "logout", 7, {}, { type: "login" }, { type: "logout", token: "x" }, { type: "LOGOUT" }])(
        "ignora el mensaje ajeno o mal formado %j",
        (data) => {
            const channel = TestBed.inject(AuthChannel);
            const handler = vi.fn();
            channel.onLogout(handler);
            FakeChannel.instances[0]?.receive(data);
            expect(handler).not.toHaveBeenCalled();
        },
    );

    it("la función devuelta cancela la suscripción", () => {
        const channel = TestBed.inject(AuthChannel);
        const handler = vi.fn();
        channel.onLogout(handler)();
        FakeChannel.instances[0]?.receive({ type: "logout" });
        expect(handler).not.toHaveBeenCalled();
    });

    it("se cierra al destruir el servicio", () => {
        TestBed.inject(AuthChannel);
        TestBed.resetTestingModule();
        expect(FakeChannel.instances[0]?.closed).toBe(true);
    });

    it("sin BroadcastChannel todo es no-op", () => {
        vi.stubGlobal("BroadcastChannel", undefined);
        const channel = TestBed.inject(AuthChannel);
        const handler = vi.fn();
        expect(() => {
            channel.postLogout();
            channel.onLogout(handler)();
        }).not.toThrow();
        expect(FakeChannel.instances).toHaveLength(0);
    });
});
