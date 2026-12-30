import { HttpHeaders, provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ApiError, errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { RealtimeClient } from "@app/core/realtime";
import { fakeRealtime } from "@app/core/realtime/realtime-testing";
import { ANA_ID, GROUP_ID } from "@app/core/groups/group-fixtures";
import { BudgetsApi } from "./budgets-api.service";
import { BudgetsState } from "./budgets-state.service";
import { ExportActions, saveFile } from "./export-actions.service";
import { BudgetMutations } from "./mutations.service";
import { ReportsApi } from "./reports-api.service";
import { analyticsReport, budget, balanceReport, monthlyReport, personalBalanceReport } from "./reports-fixtures";
import { classify } from "@app/core/api/write-outcome";
import { HouseholdReportsState } from "./household-reports-state.service";
import { MyReportsState } from "./my-reports-state.service";
import { params } from "./reports-testing";

function setup() {
    const activeId = signal<string | null>(GROUP_ID);
    const userId = signal(ANA_ID);
    const drop = vi.fn();
    const realtime = fakeRealtime();
    TestBed.configureTestingModule({
        providers: [
            HouseholdReportsState,
            MyReportsState,
            BudgetsState,
            { provide: RealtimeClient, useValue: realtime.client },
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: ActiveGroup, useValue: { activeId, status: signal("ready"), drop } },
            { provide: AuthService, useValue: { user: () => ({ id: userId() }) } },
        ],
    });
    return { activeId, userId, drop, realtime, http: TestBed.inject(HttpTestingController) };
}

const tick = async () => {
    TestBed.tick();
    for (let i = 0; i < 6; i++) {
        await Promise.resolve();
    }
};

describe("APIs de F22: parámetros exactos", () => {
    it.each([
        ["budget", "/api/v1/reportes/gasto-vs-presupuesto", { grupo: GROUP_ID, mes: "2026-12" }],
        ["balance", "/api/v1/reportes/balance", { grupo: GROUP_ID, mes: "2026-12" }],
        ["distribution", "/api/v1/reportes/distribucion-gastos", { grupo: GROUP_ID, mes: "2026-12" }],
        ["analytics", "/api/v1/reportes/analitica", { grupo: GROUP_ID, mes: "2026-12" }],
    ] as const)("%s manda grupo y mes, nada más", (method, url, expected) => {
        const { http } = setup();
        const api = TestBed.inject(ReportsApi);
        const call = api[method].bind(api) as (group: string, period: { mes: string }) => { subscribe: () => void };
        call(GROUP_ID, { mes: "2026-12" }).subscribe();
        expect(params(http.expectOne((r) => r.url === url))).toEqual(expected);
    });

    it("con ventana manda from y to con zona", () => {
        const { http } = setup();
        const period = { from: "2026-07-01T00:00:00-06:00", to: "2027-01-01T00:00:00-06:00" };
        TestBed.inject(ReportsApi).analytics(GROUP_ID, period).subscribe();
        expect(params(http.expectOne((r) => r.url.endsWith("/reportes/analitica")))).toEqual({
            grupo: GROUP_ID,
            ...period,
        });
    });

    it("las rutas personales no mandan grupo (R3, R5, R6)", () => {
        const { http } = setup();
        const api = TestBed.inject(ReportsApi);
        api.personalBalance().subscribe();
        api.personalDistribution({ mes: "2026-12" }).subscribe();
        expect(params(http.expectOne((r) => r.url === "/api/v1/reportes/personal/balance"))).toEqual({});
        expect(params(http.expectOne((r) => r.url === "/api/v1/reportes/personal/distribucion-gastos"))).toEqual({
            mes: "2026-12",
        });
    });

    it("el mensual manda solo el mes", () => {
        const { http } = setup();
        const api = TestBed.inject(ReportsApi);
        api.monthly("2026-12").subscribe();
        expect(params(http.expectOne((r) => r.url.endsWith("/reportes/mensual")))).toEqual({ mes: "2026-12" });
    });

    it("presupuestos", () => {
        const { http } = setup();
        TestBed.inject(BudgetsApi).list(GROUP_ID, 2).subscribe();
        expect(params(http.expectOne((r) => r.url.endsWith("/presupuestos")))).toEqual({
            grupo: GROUP_ID,
            sortBy: "periodStart",
            order: "desc",
            limit: "20",
            page: "2",
        });
    });
});

describe("classify", () => {
    const api = (status: number, details: { field: string; message: string }[] = []) =>
        new ApiError(status, "conflict", "x", details);

    it.each([
        [400, "validation"],
        [403, "forbidden"],
        [404, "missing"],
        [409, "conflict"],
        [422, "unprocessable"],
        [429, "throttled"],
        [503, "unavailable"],
        [504, "timeout"],
        [500, "unknown"],
        [0, "unknown"],
    ])("estado %i → %s", (status, kind) => {
        const error = api(status, status === 400 ? [{ field: "x", message: "y" }] : []);
        expect(classify(error).kind).toBe(kind);
    });

    it("un 400 sin detalles y un error ajeno son desconocidos", () => {
        expect(classify(api(400)).kind).toBe("unknown");
        expect(classify(new Error("x")).kind).toBe("unknown");
    });
});

describe("mutaciones", () => {
    const body = {
        groupId: GROUP_ID,
        categoryId: "c0000000-0000-4000-8000-000000000001",
        limitAmountInCents: 1000,
        periodStart: "2026-12-01T00:00:00-06:00",
        periodEnd: "2027-01-01T00:00:00-06:00",
    };

    it("un doble envío síncrono hace un solo POST y comparte el resultado", async () => {
        const { http } = setup();
        const mutations = TestBed.inject(BudgetMutations);
        const first = mutations.create(body);
        const second = mutations.create(body);
        const request = http.expectOne((r) => r.method === "POST" && r.url.endsWith("/presupuestos"));
        expect(request.request.body).toEqual(body);
        expect(request.request.headers.has("Idempotency-Key")).toBe(false);
        request.flush(budget());
        expect(await first).toEqual(await second);
        http.verify();
    });

    it("un fallo no se reintenta y deja volver a enviar", async () => {
        const { http } = setup();
        const mutations = TestBed.inject(BudgetMutations);
        const pending = mutations.create(body);
        http.expectOne((r) => r.method === "POST").flush(
            { error: { code: "conflict", message: "x" } },
            { status: 409, statusText: "e" },
        );
        expect((await pending).kind).toBe("conflict");
        http.expectNone((r) => r.method === "POST");
        expect(mutations.busy(GROUP_ID)).toBe(false);
    });
});

describe("HouseholdReportsState", () => {
    it("conserva un Block por vista: volver a una pestaña ya resuelta no repite la consulta", async () => {
        const { http } = setup();
        const state = TestBed.inject(HouseholdReportsState);
        state.load("balance", { mes: "2026-12" });
        http.expectOne((r) => r.url.endsWith("/reportes/balance")).flush({ data: balanceReport() });
        await tick();
        state.load("analitica", { mes: "2026-12" });
        http.expectOne((r) => r.url.endsWith("/reportes/analitica")).flush({ data: analyticsReport() });
        await tick();
        state.load("balance", { mes: "2026-12" });
        http.expectNone((r) => r.url.endsWith("/reportes/balance"));
        expect(state.balance.state().status).toBe("ready");
        expect(state.receivedAt("balance")).toBeInstanceOf(Date);
    });

    it("cambiar el periodo vuelve a consultar y descarta la respuesta tardía", async () => {
        const { http } = setup();
        const state = TestBed.inject(HouseholdReportsState);
        state.load("balance", { mes: "2026-11" });
        const late = http.expectOne((r) => r.url.endsWith("/reportes/balance"));
        state.load("balance", { mes: "2026-12" });
        const current = http.expectOne((r) => r.url.endsWith("/reportes/balance") && r.params.get("mes") === "2026-12");
        current.flush({ data: balanceReport({ household: { totalOwedInCents: 7 } }) });
        await tick();
        late.flush({ data: balanceReport({ household: { totalOwedInCents: 1 } }) });
        await tick();
        expect(state.balance.state().data?.household.totalOwedInCents).toBe(7);
    });

    it("«Actualizar» repite la vista visible y olvida las demás", async () => {
        const { http } = setup();
        const state = TestBed.inject(HouseholdReportsState);
        state.load("balance", { mes: "2026-12" });
        http.expectOne((r) => r.url.endsWith("/reportes/balance")).flush({ data: balanceReport() });
        state.load("analitica", { mes: "2026-12" });
        http.expectOne((r) => r.url.endsWith("/reportes/analitica")).flush({ data: analyticsReport() });
        await tick();
        state.refresh("analitica");
        http.expectOne((r) => r.url.endsWith("/reportes/analitica")).flush({ data: analyticsReport() });
        await tick();
        expect(state.balance.state().status).toBe("idle");
        state.load("balance", { mes: "2026-12" });
        http.expectOne((r) => r.url.endsWith("/reportes/balance"));
    });

    it("un 403 descarta el hogar y el cambio de hogar o de persona reinicia todo", async () => {
        const { http, drop, activeId, userId } = setup();
        const state = TestBed.inject(HouseholdReportsState);
        state.load("balance", { mes: "2026-12" });
        http.expectOne((r) => r.url.endsWith("/reportes/balance")).flush(
            { error: { code: "forbidden", message: "x" } },
            { status: 403, statusText: "e" },
        );
        await tick();
        expect(drop).toHaveBeenCalledWith(GROUP_ID);
        state.load("balance", { mes: "2026-12" });
        http.expectOne((r) => r.url.endsWith("/reportes/balance")).flush({ data: balanceReport() });
        await tick();
        activeId.set("dddddddd-dddd-4ddd-8ddd-dddddddd0002");
        TestBed.tick();
        expect(state.balance.state().status).toBe("idle");
        state.load("balance", { mes: "2026-12" });
        http.expectOne((r) => r.url.endsWith("/reportes/balance")).flush({ data: balanceReport() });
        await tick();
        userId.set("otra-persona");
        TestBed.tick();
        expect(state.balance.state().status).toBe("idle");
    });

    it("sin hogar no consulta", () => {
        const { http, activeId } = setup();
        activeId.set(null);
        const state = TestBed.inject(HouseholdReportsState);
        state.load("balance", { mes: "2026-12" });
        http.expectNone((r) => r.url.endsWith("/reportes/balance"));
    });
});

describe("MyReportsState (R3, R11)", () => {
    it("cambiar de hogar activo no olvida ni repite lo propio", async () => {
        const { http, activeId } = setup();
        const state = TestBed.inject(MyReportsState);
        state.load("balance", {});
        http.expectOne((r) => r.url.endsWith("/reportes/personal/balance")).flush({ data: personalBalanceReport() });
        activeId.set(null);
        await tick();
        activeId.set("otro");
        await tick();
        state.load("balance", {});
        http.expectNone((r) => r.url.endsWith("/reportes/personal/balance"));
        expect(state.balance.state().status).toBe("ready");
    });

    it("cambiar de usuario lo invalida", async () => {
        const { http, userId } = setup();
        const state = TestBed.inject(MyReportsState);
        state.load("mensual", { mes: "2026-12" });
        http.expectOne((r) => r.url.endsWith("/reportes/mensual")).flush({ data: monthlyReport() });
        userId.set("otra-persona");
        await tick();
        expect(state.monthly.state().status).toBe("idle");
    });

    it("un 403 no retira ningún hogar", () => {
        const { http, drop } = setup();
        const state = TestBed.inject(MyReportsState);
        state.load("balance", {});
        http.expectOne((r) => r.url.endsWith("/reportes/personal/balance")).flush(
            { error: { code: "forbidden", message: "x" } },
            { status: 403, statusText: "e" },
        );
        expect(drop).not.toHaveBeenCalled();
        expect(state.balance.state().status).toBe("error");
    });
});

describe("BudgetsState", () => {
    it("el mes y «Todos» son bloques distintos y «Actualizar» no duplica un pedido en vuelo", async () => {
        const { http } = setup();
        const state = TestBed.inject(BudgetsState);
        state.loadMonth("2026-12");
        state.reload();
        expect(http.match((r) => r.url.endsWith("/gasto-vs-presupuesto"))).toHaveLength(1);
        state.loadAll(2);
        expect(state.report.state().status).toBe("idle");
        http.expectOne((r) => r.url.endsWith("/presupuestos")).flush({
            data: [],
            page: 2,
            limit: 20,
            total: 0,
            totalPages: 1,
        });
        await tick();
        expect(state.all.state().status).toBe("ready");
    });
});

describe("ExportActions", () => {
    const csvBlob = () => new Blob(["\uFEFFReporte ejecutivo del hogar"], { type: "text/csv; charset=utf-8" });

    it("usa el nombre de Content-Disposition y pide blob con grupo y periodo explícito", async () => {
        const { http } = setup();
        const pending = TestBed.inject(ExportActions).run("csv", GROUP_ID, { mes: "2026-12" });
        const request = http.expectOne((r) => r.url.endsWith("/reportes/exportar/csv"));
        expect(request.request.responseType).toBe("blob");
        expect(params(request)).toEqual({ grupo: GROUP_ID, mes: "2026-12" });
        request.flush(csvBlob(), {
            headers: new HttpHeaders({
                "Content-Disposition": 'attachment; filename="reporte-ejecutivo-20261201-20261231.csv"',
            }),
        });
        const outcome = await pending;
        expect(outcome.kind === "ok" && outcome.value.name).toBe("reporte-ejecutivo-20261201-20261231.csv");
    });

    it("sin cabecera legible deriva el nombre del periodo pedido", async () => {
        const { http } = setup();
        const pending = TestBed.inject(ExportActions).run("excel", GROUP_ID, {
            from: "2026-07-01T00:00:00-06:00",
            to: "2027-01-01T00:00:00-06:00",
        });
        http.expectOne((r) => r.url.endsWith("/exportar/excel")).flush(
            new Blob(["PK"], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
        );
        const outcome = await pending;
        expect(outcome.kind === "ok" && outcome.value.name).toBe("reporte-ejecutivo-20260701-20261231.xlsx");
    });

    it.each([
        ["vacío", new Blob([], { type: "application/pdf" })],
        ["de otro tipo", new Blob(["<html>"], { type: "text/html" })],
    ])("un cuerpo %s no es un informe", async (_name, blob) => {
        const { http } = setup();
        const pending = TestBed.inject(ExportActions).run("pdf", GROUP_ID, { mes: "2026-12" });
        http.expectOne((r) => r.url.endsWith("/exportar/pdf")).flush(blob);
        expect((await pending).kind).toBe("invalid");
    });

    it("un error con cuerpo Blob JSON conserva su código", async () => {
        const { http } = setup();
        const pending = TestBed.inject(ExportActions).run("pdf", GROUP_ID, { mes: "2026-12" });
        http.expectOne((r) => r.url.endsWith("/exportar/pdf")).flush(
            new Blob([JSON.stringify({ error: { code: "unprocessable_entity", message: "report_too_large" } })], {
                type: "application/json",
            }),
            { status: 422, statusText: "e" },
        );
        expect((await pending).kind).toBe("unprocessable");
    });

    it("un solo vuelo por formato; otro formato corre aparte", () => {
        const { http } = setup();
        const actions = TestBed.inject(ExportActions);
        void actions.run("csv", GROUP_ID, { mes: "2026-12" });
        void actions.run("csv", GROUP_ID, { mes: "2026-12" });
        void actions.run("pdf", GROUP_ID, { mes: "2026-12" });
        expect(http.match((r) => r.url.endsWith("/exportar/csv"))).toHaveLength(1);
        expect(http.match((r) => r.url.endsWith("/exportar/pdf"))).toHaveLength(1);
        expect(actions.busy(GROUP_ID, "csv")).toBe(true);
    });

    it("saveFile crea un enlace temporal y lo revoca después", async () => {
        const create = vi.fn().mockReturnValue("blob:x");
        const revoke = vi.fn();
        Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
        const clicks: string[] = [];
        const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
            this: HTMLAnchorElement,
        ) {
            clicks.push(this.download);
        });
        saveFile({ blob: csvBlob(), name: "reporte-ejecutivo-20261201-20261231.csv" });
        expect(clicks).toEqual(["reporte-ejecutivo-20261201-20261231.csv"]);
        expect(document.querySelector("a[download]")).toBeNull();
        expect(revoke).not.toHaveBeenCalled();
        await new Promise((resolve) => setTimeout(resolve, 5));
        expect(revoke).toHaveBeenCalledWith("blob:x");
        click.mockRestore();
        Reflect.deleteProperty(URL, "createObjectURL");
        Reflect.deleteProperty(URL, "revokeObjectURL");
    });
});
