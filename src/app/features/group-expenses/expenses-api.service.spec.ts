import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { GROUP_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import { categoryId, expensePage } from "./expense-fixtures";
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
        api.split(equal, "clave-de-prueba-1").subscribe();
        const first = http.expectOne(`${API}/gastos/repartir`);
        expect(first.request.method).toBe("POST");
        expect(first.request.body).toEqual(equal);
        const exact: SplitExpenseBody = {
            ...equal,
            splitType: "exact",
            participants: [{ userId: LUIS_ID, amountInCents: 10_000 }],
        };
        api.split(exact, "clave-de-prueba-2").subscribe();
        expect(http.expectOne(`${API}/gastos/repartir`).request.body).toEqual(exact);
    });

    it("split envía la cabecera Idempotency-Key con la clave recibida", () => {
        const { api, http } = setup();
        const body: SplitExpenseBody = {
            groupId: GROUP_ID,
            categoryId: categoryId(1),
            description: "Despensa",
            amountInCents: 10_000,
            splitType: "equal",
            participants: [{ userId: LUIS_ID }],
        };
        api.split(body, "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d").subscribe();
        const req = http.expectOne(`${API}/gastos/repartir`);
        expect(req.request.headers.get("Idempotency-Key")).toBe("0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d");
    });

    it("list entrega totalInCents de la misma respuesta, sin pedir el reporte", () => {
        const { api, http } = setup();
        let total: number | undefined;
        api.list({ groupId: GROUP_ID, page: 2, month: "2026-12", categoryId: null }).subscribe((page) => {
            total = page.totalInCents;
        });
        http.expectOne((r) => r.url === `${API}/gastos`).flush(expensePage([], { total: 45, totalInCents: 123_456 }));
        expect(total).toBe(123_456);
        http.verify();
    });

    it("update envía PATCH /gastos/{id} con el cuerpo parcial", () => {
        const { api, http } = setup();
        const body = { description: "Nueva", notes: null, split: [{ userId: LUIS_ID, amountInCents: 5_000 }] };
        api.update("g1", body).subscribe();
        const req = http.expectOne(`${API}/gastos/g1`);
        expect(req.request.method).toBe("PATCH");
        expect(req.request.body).toEqual(body);
        expect(req.request.headers.has("Idempotency-Key")).toBe(false);
    });

    it("remove envía DELETE /gastos/{id}", () => {
        const { api, http } = setup();
        const done = vi.fn();
        api.remove("g1").subscribe(done);
        const req = http.expectOne(`${API}/gastos/g1`);
        expect(req.request.method).toBe("DELETE");
        expect(req.request.headers.has("Idempotency-Key")).toBe(false);
        req.flush(null, { status: 204, statusText: "No Content" });
        expect(done).toHaveBeenCalledOnce();
    });
});
