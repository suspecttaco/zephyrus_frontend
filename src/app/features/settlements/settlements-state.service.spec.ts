import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { directBalances, planPayments } from "@app/core/balances/balances-fixtures";
import { ActiveGroup } from "@app/core/groups";
import { ANA_ID, GROUP_ID, LUIS_ID, OTHER_GROUP_ID } from "@app/core/groups/group-fixtures";
import { oneOfEach, settlementPage } from "@app/core/settlements/settlements-fixtures";
import { failure } from "./settlements-testing";
import { SettlementsState } from "./settlements-state.service";

function setup() {
    const activeId = signal<string | null>(GROUP_ID);
    const user = signal({ id: ANA_ID });
    const drop = vi.fn();
    TestBed.configureTestingModule({
        providers: [
            SettlementsState,
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: ActiveGroup, useValue: { activeId, drop } },
            { provide: AuthService, useValue: { user } },
        ],
    });
    return {
        state: TestBed.inject(SettlementsState),
        http: TestBed.inject(HttpTestingController),
        activeId,
        user,
        drop,
    };
}

const direct = (group = GROUP_ID) => `/api/v1/grupos/${group}/balance`;
const plan = (group = GROUP_ID) => `/api/v1/grupos/${group}/deudas`;
const LIST = "/api/v1/liquidaciones";

afterEach(() => {
    TestBed.resetTestingModule();
});

describe("SettlementsState", () => {
    it("loadBalances pide balance y deudas del hogar activo, una vez cada uno", () => {
        const { state, http } = setup();
        state.loadBalances();
        http.expectOne(direct()).flush({ data: directBalances() });
        http.expectOne(plan()).flush({ data: planPayments() });
        expect(state.direct.state().data).toEqual(directBalances());
        expect(state.plan.state().data).toEqual(planPayments());
        expect(state.direct.state().status).toBe("ready");
    });

    it("loadList envía la consulta con el hogar activo", () => {
        const { state, http } = setup();
        state.loadList({ page: 2, pending: false, toUserId: ANA_ID });
        const request = http.expectOne((r) => r.url === LIST);
        expect(request.request.params.get("grupo")).toBe(GROUP_ID);
        expect(request.request.params.get("page")).toBe("2");
        expect(request.request.params.get("pendiente")).toBe("false");
        expect(request.request.params.get("toUserId")).toBe(ANA_ID);
        request.flush(settlementPage(oneOfEach()));
        expect(state.list.state().data?.data).toHaveLength(5);
    });

    it("la respuesta tardía de un intento anterior se descarta", () => {
        const { state, http } = setup();
        state.loadList({ page: 1, pending: true });
        const first = http.expectOne((r) => r.url === LIST);
        state.loadList({ page: 2, pending: true });
        const second = http.expectOne((r) => r.url === LIST && r.params.get("page") === "2");
        second.flush(settlementPage([oneOfEach()[0]], { page: 2 }));
        first.flush(settlementPage(oneOfEach(), { page: 1 }));
        expect(state.list.state().data?.page).toBe(2);
        expect(state.list.state().data?.data).toHaveLength(1);
    });

    it("«Actualizar» no duplica el pedido que ya va en vuelo y repite los demás", () => {
        const { state, http } = setup();
        state.loadBalances();
        state.loadList({ page: 1, pending: true });
        http.expectOne(plan()).flush({ data: planPayments() });
        http.expectOne((r) => r.url === LIST).flush(settlementPage([]));
        state.reloadAll();
        expect(http.match(direct())).toHaveLength(1);
        http.expectOne(plan());
        http.expectOne((r) => r.url === LIST);
        expect(state.busy()).toBe(true);
    });

    it("reload de la lista sin consulta previa no pide nada", () => {
        const { state, http } = setup();
        state.reload("list");
        http.expectNone((r) => r.url === LIST);
    });

    it("reload de un solo bloque repite solo su consulta", () => {
        const { state, http } = setup();
        state.loadBalances();
        http.expectOne(direct()).flush({ data: [] });
        http.expectOne(plan()).flush({ data: [] });
        state.reload("plan");
        http.expectOne(plan()).flush({ data: [] });
        http.expectNone(direct());
    });

    it("al cambiar de hogar se reinicia antes de pedir de nuevo", () => {
        const { state, http, activeId } = setup();
        state.loadBalances();
        http.expectOne(direct()).flush({ data: directBalances() });
        http.expectOne(plan()).flush({ data: planPayments() });
        activeId.set(OTHER_GROUP_ID);
        TestBed.tick();
        expect(state.direct.state()).toEqual({ status: "idle", data: null, error: null });
        expect(state.plan.state().data).toBeNull();
        state.loadBalances();
        http.expectOne(direct(OTHER_GROUP_ID));
        http.expectOne(plan(OTHER_GROUP_ID));
    });

    it("al cambiar de usuario no queda nada del anterior", () => {
        const { state, http, user } = setup();
        state.loadList({ page: 1, pending: true });
        http.expectOne((r) => r.url === LIST).flush(settlementPage(oneOfEach()));
        user.set({ id: LUIS_ID });
        TestBed.tick();
        expect(state.list.state().data).toBeNull();
        state.reload("list");
        http.expectNone((r) => r.url === LIST);
    });

    it("un 403 o 404 de balance descarta el hogar; un 500 no", () => {
        const { state, http, drop } = setup();
        state.loadBalances();
        const denied = failure(403, "forbidden");
        http.expectOne(direct()).flush(denied.body, denied.init);
        http.expectOne(plan()).flush({ data: [] });
        expect(drop).toHaveBeenCalledWith(GROUP_ID);
        state.reload("direct");
        const broken = failure(500);
        http.expectOne(direct()).flush(broken.body, broken.init);
        expect(drop).toHaveBeenCalledTimes(1);
        expect(state.direct.state().status).toBe("error");
    });

    it("un fallo de deudas o de la lista no descarta el hogar", () => {
        const { state, http, drop } = setup();
        state.loadBalances();
        state.loadList({ page: 1, pending: true });
        const missing = failure(404, "not_found");
        http.expectOne(plan()).flush(missing.body, missing.init);
        http.expectOne((r) => r.url === LIST).flush(missing.body, missing.init);
        http.expectOne(direct()).flush({ data: [] });
        expect(drop).not.toHaveBeenCalled();
    });

    it("sin hogar activo no pide nada", () => {
        const { state, http, activeId } = setup();
        activeId.set(null);
        state.loadBalances();
        state.loadList({ page: 1, pending: true });
        http.verify();
    });
});
