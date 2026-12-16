import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { GROUP_ID } from "../groups/group-fixtures";
import { HouseholdDebtsApi } from "./household-debts-api.service";
import { DEBT_ID, EXPENSE_ID } from "./household-debts-fixtures";
import type { CreateDebtBody } from "./household-debts-model";

const URL = "/api/v1/deudas-hogar";
const KEY = "0b0b0b0b-1111-4222-8333-444444444444";

function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(HouseholdDebtsApi), http: TestBed.inject(HttpTestingController) };
}

function paramsOf(request: { request: { params: { keys(): string[]; get(key: string): string | null } } }) {
    return Object.fromEntries(request.request.params.keys().map((key) => [key, request.request.params.get(key)]));
}

const BODY: CreateDebtBody = {
    groupId: GROUP_ID,
    debtorId: "ffffffff-ffff-4fff-8fff-ffffffff7a8b",
    concept: "Súper",
    amountInCents: 4000,
    source: { type: "EXPENSE", expenseId: EXPENSE_ID },
};

describe("HouseholdDebtsApi", () => {
    it("la lista pide createdAt descendente, 20 por página y ni estado ni rol sin filtro", () => {
        const { api, http } = setup();
        api.list(GROUP_ID, { page: 1 }).subscribe();
        const request = http.expectOne((r) => r.url === URL);
        expect(request.request.method).toBe("GET");
        expect(paramsOf(request)).toEqual({
            grupo: GROUP_ID,
            sortBy: "createdAt",
            order: "desc",
            limit: "20",
            page: "1",
        });
        request.flush({});
    });

    it("el estado y la participación viajan como estado y rol", () => {
        const { api, http } = setup();
        api.list(GROUP_ID, { page: 3, status: "DISPUTED", role: "deudor" }).subscribe();
        const request = http.expectOne((r) => r.url === URL);
        expect(paramsOf(request)).toMatchObject({ page: "3", estado: "DISPUTED", rol: "deudor" });
        request.flush({});
        api.list(GROUP_ID, { page: 1, status: null, role: "acreedor" }).subscribe();
        const second = http.expectOne((r) => r.url === URL);
        expect(second.request.params.has("estado")).toBe(false);
        expect(second.request.params.get("rol")).toBe("acreedor");
        second.flush({});
    });

    it("resumen, detalle y cobros usan su ruta y consulta exactas, sin sortBy", () => {
        const { api, http } = setup();
        api.summary(GROUP_ID).subscribe();
        const summary = http.expectOne((r) => r.url === `${URL}/resumen`);
        expect(paramsOf(summary)).toEqual({ grupo: GROUP_ID });
        summary.flush({});
        api.get(DEBT_ID).subscribe();
        const get = http.expectOne(`${URL}/${DEBT_ID}`);
        expect(get.request.method).toBe("GET");
        get.flush({});
        api.collections(DEBT_ID, 2).subscribe();
        const collections = http.expectOne((r) => r.url === `${URL}/${DEBT_ID}/cobros`);
        expect(paramsOf(collections)).toEqual({ page: "2", limit: "20" });
        collections.flush({});
    });

    it("crear y cobrar llevan Idempotency-Key y el cuerpo exacto", () => {
        const { api, http } = setup();
        api.create(BODY, KEY).subscribe();
        const create = http.expectOne(URL);
        expect(create.request.method).toBe("POST");
        expect(create.request.body).toEqual(BODY);
        expect(create.request.headers.get("Idempotency-Key")).toBe(KEY);
        create.flush({});
        api.collect(DEBT_ID, 1500, KEY).subscribe();
        const collect = http.expectOne(`${URL}/${DEBT_ID}/cobros`);
        expect(collect.request.method).toBe("POST");
        expect(collect.request.body).toEqual({ amountInCents: 1500 });
        expect(collect.request.headers.get("Idempotency-Key")).toBe(KEY);
        collect.flush({});
    });

    it("disputar, retirar, resolver y anular van a su sufijo sin Idempotency-Key", () => {
        const { api, http } = setup();
        const cases: [() => void, string, unknown][] = [
            [() => void api.dispute(DEBT_ID, "Monto duplicado").subscribe(), "disputar", { reason: "Monto duplicado" }],
            [() => void api.withdraw(DEBT_ID).subscribe(), "retirar-disputa", {}],
            [() => void api.resolve(DEBT_ID, "KEEP").subscribe(), "resolver-disputa", { action: "KEEP" }],
            [() => void api.resolve(DEBT_ID, "CANCEL").subscribe(), "resolver-disputa", { action: "CANCEL" }],
            [() => void api.cancel(DEBT_ID).subscribe(), "anular", {}],
        ];
        for (const [run, suffix, body] of cases) {
            run();
            const request = http.expectOne(`${URL}/${DEBT_ID}/${suffix}`);
            expect(request.request.method).toBe("POST");
            expect(request.request.body).toEqual(body);
            expect(request.request.headers.has("Idempotency-Key")).toBe(false);
            request.flush({});
        }
    });

    it("el selector de gastos pide /gastos más recientes primero y el gasto por id", () => {
        const { api, http } = setup();
        api.expenses(GROUP_ID, 2).subscribe();
        const list = http.expectOne((r) => r.url === "/api/v1/gastos");
        expect(paramsOf(list)).toEqual({ grupo: GROUP_ID, page: "2", limit: "20", sortBy: "date", order: "desc" });
        list.flush({});
        api.expense(EXPENSE_ID).subscribe();
        http.expectOne(`/api/v1/gastos/${EXPENSE_ID}`).flush({});
    });
});
