import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { netRows } from "@app/core/balances/balances-fixtures";
import { ActiveGroup } from "@app/core/groups";
import { ANA_ID, GROUP_ID, OTHER_GROUP_ID } from "@app/core/groups/group-fixtures";
import { RealtimeClient } from "@app/core/realtime";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import { fakeRealtime } from "@app/core/realtime/realtime-testing";
import { ModalOutcome } from "@app/shared";
import { BalancesState } from "./balances-state.service";
import { BASE, failure, URLS } from "./balances-testing";

function setup() {
    const activeId = signal<string | null>(GROUP_ID);
    const user = signal({ id: ANA_ID });
    const drop = vi.fn();
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: ActiveGroup, useValue: { activeId, drop } },
            { provide: AuthService, useValue: { user } },
            BalancesState,
        ],
    });
    return { state: TestBed.inject(BalancesState), http: TestBed.inject(HttpTestingController), activeId, user, drop };
}

const flushTick = async () => {
    TestBed.tick();
    for (let i = 0; i < 4; i++) {
        await Promise.resolve();
    }
};

afterEach(() => {
    TestBed.resetTestingModule();
});

describe("BalancesState", () => {
    it("carga los cuatro bloques de la vista principal en paralelo con su propio estado", async () => {
        const { state, http } = setup();
        state.loadMain();
        expect(state.nets.state().status).toBe("loading");
        expect(state.summary.state().status).toBe("loading");
        http.expectOne(URLS.nets).flush({ data: netRows() });
        http.expectOne(URLS.plan).flush({ data: [] });
        const { body, init } = failure(500);
        http.expectOne(URLS.direct).flush(body, init);
        http.expectOne(URLS.summary).flush({ data: {} });
        await flushTick();
        expect(state.nets.state().status).toBe("ready");
        expect(state.nets.state().data).toEqual(netRows());
        expect(state.direct.state().status).toBe("error");
        expect(state.plan.state().status).toBe("ready");
    });

    it("descarta la respuesta de un intento anterior", async () => {
        const { state, http } = setup();
        state.loadMain();
        const first = http.expectOne(URLS.nets);
        http.expectOne(URLS.plan);
        http.expectOne(URLS.direct);
        http.expectOne(URLS.summary);
        state.reload("nets");
        const second = http.expectOne(URLS.nets);
        second.flush({ data: [{ userId: ANA_ID, netInCents: 5 }] });
        first.flush({ data: [{ userId: ANA_ID, netInCents: 999 }] });
        await flushTick();
        expect(state.nets.state().data).toEqual([{ userId: ANA_ID, netInCents: 5 }]);
    });

    it("reloadAll ignora los bloques que ya están en vuelo (un solo pedido por bloque)", async () => {
        const { state, http } = setup();
        state.loadMain();
        http.match(() => true).forEach((r) => {
            r.flush({ data: [] });
        });
        await flushTick();
        state.reloadAll("main");
        expect(http.match(() => true)).toHaveLength(4);
        state.reloadAll("main");
        expect(http.match(() => true)).toHaveLength(0);
    });

    it("reloadAll de la vista personal pide mi-parte y avisa al detalle; no toca los balances", () => {
        const { state, http } = setup();
        const before = state.detailTick();
        state.reloadAll("mine");
        expect(http.match(() => true).map((r) => r.request.url)).toEqual([URLS.mine]);
        expect(state.detailTick()).toBe(before + 1);
        state.detailBusy.set(true);
        state.reloadAll("mine");
        expect(state.detailTick()).toBe(before + 1);
        expect(http.match(() => true)).toHaveLength(0);
    });

    it("no avisa al detalle mientras el detalle está ocupado", () => {
        const { state, http } = setup();
        state.detailBusy.set(true);
        const before = state.detailTick();
        state.reloadAll("mine");
        http.match(() => true);
        expect(state.detailTick()).toBe(before);
    });

    it("al cambiar de hogar vacía los bloques antes de pedir de nuevo", async () => {
        const { state, http, activeId } = setup();
        state.loadMain();
        http.match(() => true).forEach((r) => {
            r.flush({ data: r.request.url === URLS.nets ? netRows() : [] });
        });
        await flushTick();
        expect(state.nets.state().data).not.toBeNull();
        activeId.set(OTHER_GROUP_ID);
        await flushTick();
        expect(state.nets.state()).toEqual({ status: "idle", data: null, error: null });
        state.loadMain();
        expect(http.match(() => true).map((r) => r.request.url)).toContain(
            BASE.replace(GROUP_ID, OTHER_GROUP_ID) + "/balances",
        );
    });

    it("una respuesta del hogar anterior no pisa al nuevo", async () => {
        const { state, http, activeId } = setup();
        state.loadMain();
        const old = http.expectOne(URLS.nets);
        http.match(() => true);
        activeId.set(OTHER_GROUP_ID);
        await flushTick();
        old.flush({ data: netRows() });
        await flushTick();
        expect(state.nets.state().data).toBeNull();
    });

    it("al cambiar de usuario vacía el estado", async () => {
        const { state, http, user } = setup();
        state.loadMain();
        http.match(() => true).forEach((r) => {
            r.flush({ data: [] });
        });
        await flushTick();
        user.set({ id: "99999999-9999-4999-8999-999999999999" });
        await flushTick();
        expect(state.nets.state().status).toBe("idle");
        expect(state.summary.state().data).toBeNull();
    });

    it.each([403, 404])("un %i de balances descarta el hogar", async (status) => {
        const { state, http, drop } = setup();
        state.loadMain();
        const { body, init } = failure(status, status === 403 ? "forbidden" : "not_found");
        http.expectOne(URLS.nets).flush(body, init);
        http.match(() => true);
        await flushTick();
        expect(drop).toHaveBeenCalledExactlyOnceWith(GROUP_ID);
        expect(state.nets.state().status).toBe("error");
    });

    it("un 403 de deudas, balance o resumen no descarta el hogar", async () => {
        const { state, http, drop } = setup();
        state.loadMain();
        const { body, init } = failure(403, "forbidden");
        http.expectOne(URLS.nets);
        http.expectOne(URLS.plan).flush(body, init);
        http.expectOne(URLS.direct).flush(body, init);
        http.expectOne(URLS.summary).flush(body, init);
        await flushTick();
        expect(drop).not.toHaveBeenCalled();
    });

    it("un 403 de mi-parte se marca como prohibido sin descartar el hogar", async () => {
        const { state, http, drop } = setup();
        state.loadMyShare();
        const { body, init } = failure(403, "forbidden");
        http.expectOne(URLS.mine).flush(body, init);
        await flushTick();
        expect(state.myShareForbidden()).toBe(true);
        expect(drop).not.toHaveBeenCalled();
    });

    it("un 500 de mi-parte no es «prohibido»", async () => {
        const { state, http } = setup();
        state.loadMyShare();
        const { body, init } = failure(500);
        http.expectOne(URLS.mine).flush(body, init);
        await flushTick();
        expect(state.myShareForbidden()).toBe(false);
        expect(state.myShare.state().status).toBe("error");
    });
});

describe("BalancesState: recarga en vivo", () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    function liveSetup() {
        const realtime = fakeRealtime();
        TestBed.overrideProvider(RealtimeClient, { useValue: realtime.client });
        return { ...setup(), realtime };
    }

    async function loaded(env: ReturnType<typeof liveSetup>) {
        env.state.loadMain();
        env.http.expectOne(URLS.nets).flush({ data: netRows() });
        env.http.expectOne(URLS.plan).flush({ data: [] });
        env.http.expectOne(URLS.direct).flush({ data: [] });
        env.http.expectOne(URLS.summary).flush({ data: {} });
        await flushTick();
    }

    it("un mensaje del hogar activo recarga los cuatro bloques en silencio, sin esqueleto y una sola vez", async () => {
        const env = liveSetup();
        await loaded(env);
        env.realtime.emit(REAL_MESSAGES.expenseCreated);
        env.realtime.emit(REAL_MESSAGES.balanceChanged);
        vi.advanceTimersByTime(499);
        env.http.expectNone(URLS.nets);
        vi.advanceTimersByTime(1);
        const nets = env.http.expectOne(URLS.nets);
        env.http.expectOne(URLS.plan);
        env.http.expectOne(URLS.direct);
        env.http.expectOne(URLS.summary);
        expect(env.state.nets.state().status).toBe("ready");
        expect(env.state.nets.loading()).toBe(false);
        expect(env.state.busy("main")).toBe(false);
        nets.flush({ data: [{ userId: ANA_ID, netInCents: 77 }] });
        await flushTick();
        expect(env.state.nets.state().data).toEqual([{ userId: ANA_ID, netInCents: 77 }]);
        vi.advanceTimersByTime(5000);
        env.http.expectNone(URLS.nets);
    });

    it("expense-saved del modal recarga los cuatro bloques al instante y en silencio; group-saved no", async () => {
        const env = liveSetup();
        await loaded(env);
        TestBed.inject(ModalOutcome).emit({ type: "group-saved", id: GROUP_ID });
        env.http.expectNone(URLS.nets);
        TestBed.inject(ModalOutcome).emit({ type: "expense-saved", id: "e1" });
        const nets = env.http.expectOne(URLS.nets);
        env.http.expectOne(URLS.plan);
        env.http.expectOne(URLS.direct);
        env.http.expectOne(URLS.summary);
        expect(env.state.nets.loading()).toBe(false);
        nets.flush({ data: [{ userId: ANA_ID, netInCents: 99 }] });
        await flushTick();
        expect(env.state.nets.state().data).toEqual([{ userId: ANA_ID, netInCents: 99 }]);
    });

    it.each(["settlement-saved", "household-debt-saved"] as const)(
        "%s del modal recarga los cuatro bloques en silencio",
        async (type) => {
            const env = liveSetup();
            await loaded(env);
            TestBed.inject(ModalOutcome).emit({ type, id: "x1" });
            env.http.expectOne(URLS.nets);
            env.http.expectOne(URLS.plan);
            env.http.expectOne(URLS.direct);
            env.http.expectOne(URLS.summary);
        },
    );

    it("un mensaje de otro hogar no recarga nada", async () => {
        const env = liveSetup();
        await loaded(env);
        env.realtime.emit({ ...REAL_MESSAGES.balanceChanged, groupId: OTHER_GROUP_ID });
        vi.advanceTimersByTime(2000);
        env.http.expectNone(URLS.nets);
        env.http.verify();
    });

    it("un fallo de la recarga silenciosa conserva los datos y el estado, sin error", async () => {
        const env = liveSetup();
        await loaded(env);
        env.realtime.emit(REAL_MESSAGES.balanceChanged);
        vi.advanceTimersByTime(500);
        const { body, init } = failure(500);
        env.http.expectOne(URLS.nets).flush(body, init);
        env.http.expectOne(URLS.plan).flush(body, init);
        env.http.expectOne(URLS.direct).flush(body, init);
        env.http.expectOne(URLS.summary).flush(body, init);
        await flushTick();
        expect(env.state.nets.state()).toEqual({ status: "ready", data: netRows(), error: null });
        expect(env.state.summary.state().status).toBe("ready");
        expect(env.drop).not.toHaveBeenCalled();
    });

    it("no recarga un bloque que ya está cargando ni los que nunca se cargaron", async () => {
        const env = liveSetup();
        env.state.loadMain();
        env.http.expectOne(URLS.nets).flush({ data: netRows() });
        env.http.expectOne(URLS.direct).flush({ data: [] });
        env.http.expectOne(URLS.summary).flush({ data: {} });
        env.http.expectOne(URLS.plan);
        await flushTick();
        expect(env.state.plan.loading()).toBe(true);
        env.realtime.emit(REAL_MESSAGES.balanceChanged);
        vi.advanceTimersByTime(500);
        env.http.expectOne(URLS.nets);
        env.http.expectOne(URLS.direct);
        env.http.expectOne(URLS.summary);
        env.http.expectNone(URLS.plan);
        env.http.expectNone(URLS.mine);
    });

    it("Mi parte recarga su bloque y avisa al detalle solo si no está ocupado", async () => {
        const env = liveSetup();
        env.state.loadMyShare();
        env.http.expectOne(URLS.mine).flush({ data: {} });
        await flushTick();
        const tick = env.state.liveTick();
        env.realtime.emit(REAL_MESSAGES.balanceChanged);
        vi.advanceTimersByTime(500);
        env.http.expectOne(URLS.mine).flush({ data: {} });
        await flushTick();
        expect(env.state.liveTick()).toBe(tick + 1);
        env.state.detailBusy.set(true);
        env.realtime.emit({ ...REAL_MESSAGES.balanceChanged, id: "otro" });
        vi.advanceTimersByTime(500);
        env.http.expectOne(URLS.mine).flush({ data: {} });
        await flushTick();
        expect(env.state.liveTick()).toBe(tick + 1);
    });

    it("la resincronización del canal recarga y los mensajes del tablero de mensualidades no", async () => {
        const env = liveSetup();
        await loaded(env);
        env.realtime.emit(REAL_MESSAGES.installmentPaid);
        vi.advanceTimersByTime(2000);
        env.http.expectNone(URLS.nets);
        env.realtime.resync();
        vi.advanceTimersByTime(500);
        env.http.expectOne(URLS.nets);
        env.http.match(() => true);
    });
});
