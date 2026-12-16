import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { GROUP_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import { categoryId, distributionReport } from "./expense-fixtures";
import type { SplitExpenseBody } from "./expense-model";
import { ExpensesApi } from "./expenses-api.service";

const API = "/api/v1";

function setup() {
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    return { api: TestBed.inject(ExpensesApi), http: TestBed.inject(HttpTestingController) };
}

describe("ExpensesApi", () => {
    it("list pide GET /gastos con grupo, 20 por página, fecha descendente y solo el mes cuando hay", () => {
        const { api, http } = setup();
        api.list({ groupId: GROUP_ID, page: 2, month: "2026-12", categoryId: null }).subscribe();
        const req = http.expectOne((r) => r.url === `${API}/gastos`);
        expect(req.request.method).toBe("GET");
        const params = Object.fromEntries(req.request.params.keys().map((key) => [key, req.request.params.get(key)]));
        expect(params).toEqual({
            grupo: GROUP_ID,
            page: "2",
            limit: "20",
            sortBy: "date",
            order: "desc",
            mes: "2026-12",
        });
    });

    it("list añade categoria solo cuando hay y no manda mes en «Todos»", () => {
        const { api, http } = setup();
        api.list({ groupId: GROUP_ID, page: 1, month: null, categoryId: categoryId(1) }).subscribe();
        const req = http.expectOne((r) => r.url === `${API}/gastos`);
        expect(req.request.params.get("categoria")).toBe(categoryId(1));
        expect(req.request.params.has("mes")).toBe(false);
        expect(req.request.params.has("from")).toBe(false);
        expect(req.request.params.has("to")).toBe(false);
    });

    it("get pide GET /gastos/{id}", () => {
        const { api, http } = setup();
        api.get(LUIS_ID).subscribe();
        const req = http.expectOne(`${API}/gastos/${LUIS_ID}`);
        expect(req.request.method).toBe("GET");
    });

    it("split envía POST /gastos/repartir con el cuerpo de partes iguales y con el exacto", () => {
        const { api, http } = setup();
        const equal: SplitExpenseBody = {
            groupId: GROUP_ID,
            categoryId: categoryId(1),
            description: "Despensa",
            amountInCents: 10_000,
            splitType: "equal",
            participants: [{ userId: LUIS_ID }],
        };
        api.split(equal).subscribe();
        const first = http.expectOne(`${API}/gastos/repartir`);
        expect(first.request.method).toBe("POST");
        expect(first.request.body).toEqual(equal);
        const exact: SplitExpenseBody = {
            ...equal,
            splitType: "exact",
            participants: [{ userId: LUIS_ID, amountInCents: 10_000 }],
        };
        api.split(exact).subscribe();
        expect(http.expectOne(`${API}/gastos/repartir`).request.body).toEqual(exact);
    });

    it("categories pide /categoriagastos con limit 100", () => {
        const { api, http } = setup();
        api.categories().subscribe();
        const req = http.expectOne((r) => r.url === `${API}/categoriagastos`);
        expect(req.request.params.get("limit")).toBe("100");
    });

    it("periodTotal pide el reporte con grupo y mes y descarta el bloque personal", () => {
        const { api, http } = setup();
        let result: unknown;
        api.periodTotal(GROUP_ID, "2026-12").subscribe((value) => {
            result = value;
        });
        const req = http.expectOne((r) => r.url === `${API}/reportes/distribucion-gastos`);
        expect(req.request.params.get("grupo")).toBe(GROUP_ID);
        expect(req.request.params.get("mes")).toBe("2026-12");
        req.flush(distributionReport(40_778, [{ id: categoryId(1), name: "Alimentos", total: 40_778 }]));
        expect(result).toEqual({
            totalInCents: 40_778,
            count: 1,
            byCategory: [
                { categoryId: categoryId(1), categoryName: "Alimentos", count: 1, totalInCents: 40_778, percent: 100 },
            ],
        });
        expect(result).not.toHaveProperty("personal");
    });

    it("update envía PATCH /gastos/{id} con el cuerpo parcial", () => {
        const { api, http } = setup();
        const body = { description: "Nueva", notes: null, split: [{ userId: LUIS_ID, amountInCents: 5_000 }] };
        api.update("g1", body).subscribe();
        const req = http.expectOne(`${API}/gastos/g1`);
        expect(req.request.method).toBe("PATCH");
        expect(req.request.body).toEqual(body);
    });

    it("remove envía DELETE /gastos/{id}", () => {
        const { api, http } = setup();
        const done = vi.fn();
        api.remove("g1").subscribe(done);
        const req = http.expectOne(`${API}/gastos/g1`);
        expect(req.request.method).toBe("DELETE");
        req.flush(null, { status: 204, statusText: "No Content" });
        expect(done).toHaveBeenCalledOnce();
    });
});
