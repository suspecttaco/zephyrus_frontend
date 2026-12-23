import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { ANA_ID, GROUP_ID, OTHER_GROUP_ID } from "@app/core/groups/group-fixtures";
import { debtPage, oneOfEachDebt, summary } from "@app/core/household-debts/household-debts-fixtures";
import { RealtimeClient } from "@app/core/realtime";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import { fakeRealtime } from "@app/core/realtime/realtime-testing";
import { ModalOutcome } from "@app/shared";
import { DebtsState } from "./debts-state.service";
import { failure } from "./debts-testing";

function setup() {
    const activeId = signal<string | null>(GROUP_ID);
    const user = signal({ id: ANA_ID });
    const drop = vi.fn();
    TestBed.configureTestingModule({
        providers: [
            DebtsState,
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: ActiveGroup, useValue: { activeId, drop } },
            { provide: AuthService, useValue: { user } },
        ],
    });
    return { state: TestBed.inject(DebtsState), http: TestBed.inject(HttpTestingController), activeId, user, drop };
}

const SUMMARY = "/api/v1/deudas-hogar/resumen";
const LIST = "/api/v1/deudas-hogar";

afterEach(() => {
    TestBed.resetTestingModule();
});

describe("DebtsState", () => {
    it("loadSummary pide el resumen del hogar activo", () => {
        const { state, http } = setup();
        state.loadSummary();
        const request = http.expectOne((r) => r.url === SUMMARY);
        expect(request.request.params.get("grupo")).toBe(GROUP_ID);
        request.flush(summary());
        expect(state.summary.state().data).toEqual(summary());
    });

    it("loadList envía el estado y el rol con el hogar activo", () => {
        const { state, http } = setup();
        state.loadList({ page: 2, status: "DISPUTED", role: "deudor" });
        const request = http.expectOne((r) => r.url === LIST);
        expect(request.request.params.get("grupo")).toBe(GROUP_ID);
        expect(request.request.params.get("page")).toBe("2");
        expect(request.request.params.get("estado")).toBe("DISPUTED");
        expect(request.request.params.get("rol")).toBe("deudor");
        request.flush(debtPage(oneOfEachDebt()));
        expect(state.list.state().data?.data).toHaveLength(4);
    });

    it("la respuesta tardía de un intento anterior se descarta", () => {
        const { state, http } = setup();
        state.loadList({ page: 1 });
        const first = http.expectOne((r) => r.url === LIST);
        state.loadList({ page: 2 });
        const second = http.expectOne((r) => r.url === LIST && r.params.get("page") === "2");
        second.flush(debtPage([oneOfEachDebt()[0]], { page: 2 }));
        first.flush(debtPage(oneOfEachDebt(), { page: 1 }));
        expect(state.list.state().data?.page).toBe(2);
        expect(state.list.state().data?.data).toHaveLength(1);
    });

    it("«Actualizar» no duplica el pedido que ya va en vuelo y repite el otro", () => {
        const { state, http } = setup();
        state.loadSummary();
        state.loadList({ page: 1 });
        http.expectOne((r) => r.url === SUMMARY).flush(summary());
        state.reloadAll();
        http.expectOne((r) => r.url === SUMMARY);
        expect(http.match((r) => r.url === LIST)).toHaveLength(1);
        state.reloadAll();
        expect(http.match(() => true)).toHaveLength(0);
    });

    it("reload de la lista repite la última consulta y sin consulta no hace nada", () => {
        const { state, http } = setup();
        state.reload("list");
        http.expectNone((r) => r.url === LIST);
        state.loadList({ page: 3, status: "ACTIVE" });
        http.expectOne((r) => r.url === LIST).flush(debtPage([]));
        state.reload("list");
        const again = http.expectOne((r) => r.url === LIST);
        expect(again.request.params.get("page")).toBe("3");
        expect(again.request.params.get("estado")).toBe("ACTIVE");
    });

    it("cada bloque falla por separado", () => {
        const { state, http } = setup();
        state.loadSummary();
        state.loadList({ page: 1 });
        http.expectOne((r) => r.url === SUMMARY).flush(failure(500).body, failure(500).init);
        http.expectOne((r) => r.url === LIST).flush(debtPage([]));
        expect(state.summary.state().status).toBe("error");
        expect(state.list.state().status).toBe("ready");
    });

    it("un 403 o 404 de la lista descarta el hogar y el resumen no", () => {
        const { state, http, drop } = setup();
        state.loadSummary();
        http.expectOne((r) => r.url === SUMMARY).flush(failure(404, "not_found").body, failure(404).init);
        expect(drop).not.toHaveBeenCalled();
        state.loadList({ page: 1 });
        http.expectOne((r) => r.url === LIST).flush(failure(403, "forbidden").body, failure(403).init);
        expect(drop).toHaveBeenCalledTimes(1);
        expect(drop).toHaveBeenCalledWith(GROUP_ID);
    });

    it("al cambiar de hogar o de usuario el estado se reinicia antes de pedir de nuevo", () => {
        const { state, http, activeId, user } = setup();
        state.loadSummary();
        http.expectOne((r) => r.url === SUMMARY).flush(summary());
        state.loadList({ page: 1 });
        http.expectOne((r) => r.url === LIST).flush(debtPage(oneOfEachDebt()));
        activeId.set(OTHER_GROUP_ID);
        state.loadSummary();
        expect(state.list.state().data).toBeNull();
        const request = http.expectOne((r) => r.url === SUMMARY);
        expect(request.request.params.get("grupo")).toBe(OTHER_GROUP_ID);
        request.flush(summary());
        user.set({ id: "otra-sesion" });
        state.loadSummary();
        expect(state.summary.state().data).toBeNull();
        http.expectOne((r) => r.url === SUMMARY).flush(summary());
    });

    it("sin hogar activo no pide nada", () => {
        const { state, http, activeId } = setup();
        activeId.set(null);
        state.loadSummary();
        state.loadList({ page: 1 });
        state.reloadAll();
        http.expectNone(() => true);
    });
});

describe("DebtsState: recarga en vivo", () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    async function loaded() {
        const realtime = fakeRealtime();
        TestBed.overrideProvider(RealtimeClient, { useValue: realtime.client });
        const env = { ...setup(), realtime };
        env.state.loadSummary();
        env.state.loadList({ page: 3, status: "DISPUTED", role: null });
        env.http.expectOne((r) => r.url === SUMMARY).flush(summary());
        env.http.expectOne((r) => r.url === LIST).flush(debtPage(oneOfEachDebt()));
        await Promise.resolve();
        return env;
    }

    type Env = Awaited<ReturnType<typeof loaded>>;
    const summaries = (env: Env) => env.http.match((r) => r.url === SUMMARY);
    const lists = (env: Env) => env.http.match((r) => r.url === LIST);

    it("un mensaje del hogar activo recarga el resumen y la lista con su consulta, en silencio y una sola vez", async () => {
        const env = await loaded();
        env.realtime.emit(REAL_MESSAGES.balanceChanged);
        env.realtime.emit(REAL_MESSAGES.expenseCreated);
        vi.advanceTimersByTime(499);
        expect(summaries(env)).toHaveLength(0);
        vi.advanceTimersByTime(1);
        const [one] = summaries(env);
        const [list] = lists(env);
        expect(one.request.params.get("grupo")).toBe(GROUP_ID);
        expect(list.request.params.get("page")).toBe("3");
        expect(list.request.params.get("estado")).toBe("DISPUTED");
        expect(env.state.summary.state().status).toBe("ready");
        expect(env.state.busy()).toBe(false);
        vi.advanceTimersByTime(5000);
        expect(summaries(env)).toHaveLength(0);
    });

    it("expense-saved del modal recarga el resumen y la lista con su consulta; group-saved no", async () => {
        const env = await loaded();
        TestBed.inject(ModalOutcome).emit({ type: "group-saved", id: GROUP_ID });
        expect(summaries(env)).toHaveLength(0);
        TestBed.inject(ModalOutcome).emit({ type: "expense-saved", id: "e1" });
        const [one] = summaries(env);
        const [list] = lists(env);
        expect(one.request.params.get("grupo")).toBe(GROUP_ID);
        expect(list.request.params.get("page")).toBe("3");
        expect(env.state.summary.state().status).toBe("ready");
        expect(env.state.busy()).toBe(false);
    });

    it("household-debt-saved del modal recarga el resumen y la lista con su consulta", async () => {
        const env = await loaded();
        TestBed.inject(ModalOutcome).emit({ type: "household-debt-saved", id: "d1" });
        const [one] = summaries(env);
        const [list] = lists(env);
        expect(one.request.params.get("grupo")).toBe(GROUP_ID);
        expect(list.request.params.get("page")).toBe("3");
    });

    it("un mensaje de otro hogar no recarga", async () => {
        const env = await loaded();
        env.realtime.emit({ ...REAL_MESSAGES.balanceChanged, groupId: OTHER_GROUP_ID });
        vi.advanceTimersByTime(2000);
        expect(summaries(env)).toHaveLength(0);
        expect(lists(env)).toHaveLength(0);
    });

    it("un fallo silencioso conserva el resumen y la lista sin descartar el hogar", async () => {
        const env = await loaded();
        env.realtime.emit(REAL_MESSAGES.balanceChanged);
        vi.advanceTimersByTime(500);
        const { body, init } = failure(404, "not_found");
        summaries(env)[0]?.flush(body, init);
        lists(env)[0]?.flush(body, init);
        await Promise.resolve();
        expect(env.state.summary.state().data).toEqual(summary());
        expect(env.state.list.state().status).toBe("ready");
        expect(env.drop).not.toHaveBeenCalled();
    });

    it("no recarga un bloque que ya está cargando", async () => {
        const env = await loaded();
        env.state.reload("summary");
        env.realtime.emit(REAL_MESSAGES.balanceChanged);
        vi.advanceTimersByTime(500);
        expect(summaries(env)).toHaveLength(1);
        expect(lists(env)).toHaveLength(1);
    });
});
