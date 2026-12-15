import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { authInterceptor, AuthService } from "@app/core/auth";
import { INTERNET_ID, MOVEMENT_ID, VISA_ID } from "./recurring-fixtures";
import { RecurringApi } from "./recurring-api.service";

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { accessToken: () => "aaa.bbb.ccc", handleUnauthorized: vi.fn() } },
        ],
    });
    return { api: TestBed.inject(RecurringApi), http: TestBed.inject(HttpTestingController) };
}

const BASE = "/api/v1";
const paymentBody = {
    name: "Internet",
    amountInCents: 59_900,
    frequency: "MONTHLY" as const,
    payDay: 12,
    accountId: VISA_ID,
    category: null,
    processingDays: 0,
    startDate: "2026-12-14",
};

describe("RecurringApi", () => {
    it("list envía GET con página, límite y solo los filtros presentes", () => {
        const { api, http } = setup();
        api.list({ page: 2, limit: 20, sortBy: "name", order: "asc", frequency: "WEEKLY", accountId: "" }).subscribe();
        const req = http.expectOne((r) => r.url === `${BASE}/pagos-recurrentes`);
        expect(req.request.method).toBe("GET");
        expect(req.request.params.get("page")).toBe("2");
        expect(req.request.params.get("limit")).toBe("20");
        expect(req.request.params.get("sortBy")).toBe("name");
        expect(req.request.params.get("order")).toBe("asc");
        expect(req.request.params.get("frequency")).toBe("WEEKLY");
        expect(req.request.params.has("accountId")).toBe(false);
        expect(req.request.params.has("category")).toBe(false);
        expect(req.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
    });

    it("get, create, update y remove usan el método y la ruta del contrato", () => {
        const { api, http } = setup();
        api.get(INTERNET_ID).subscribe();
        expect(http.expectOne(`${BASE}/pagos-recurrentes/${INTERNET_ID}`).request.method).toBe("GET");
        api.create(paymentBody).subscribe();
        const create = http.expectOne(`${BASE}/pagos-recurrentes`);
        expect(create.request.method).toBe("POST");
        expect(create.request.body).toEqual(paymentBody);
        api.update(INTERNET_ID, paymentBody).subscribe();
        const update = http.expectOne(`${BASE}/pagos-recurrentes/${INTERNET_ID}`);
        expect(update.request.method).toBe("PUT");
        expect(update.request.body).toEqual(paymentBody);
        api.remove(INTERNET_ID).subscribe();
        expect(http.expectOne(`${BASE}/pagos-recurrentes/${INTERNET_ID}`).request.method).toBe("DELETE");
    });

    it("occurrences manda el intervalo y omite paymentId y accountId vacíos", () => {
        const { api, http } = setup();
        api.occurrences({ from: "2026-12-01", to: "2027-01-01", page: 1, limit: 20, paymentId: "" }).subscribe();
        const req = http.expectOne((r) => r.url === `${BASE}/pagos-recurrentes/ocurrencias`);
        expect(req.request.params.get("from")).toBe("2026-12-01");
        expect(req.request.params.get("to")).toBe("2027-01-01");
        expect(req.request.params.get("limit")).toBe("20");
        expect(req.request.params.keys().sort()).toEqual(["from", "limit", "page", "to"]);
    });

    it("occurrences envía paymentId y nunca un límite mayor que 100", () => {
        const { api, http } = setup();
        api.occurrences({
            from: "2026-12-01",
            to: "2027-01-01",
            page: 1,
            limit: 500,
            paymentId: INTERNET_ID,
            accountId: VISA_ID,
        }).subscribe();
        const req = http.expectOne((r) => r.url === `${BASE}/pagos-recurrentes/ocurrencias`);
        expect(req.request.params.get("limit")).toBe("100");
        expect(req.request.params.get("paymentId")).toBe(INTERNET_ID);
        expect(req.request.params.get("accountId")).toBe(VISA_ID);
    });

    it("confirm envía POST a /confirmaciones con el cuerpo tal cual", () => {
        const { api, http } = setup();
        const body = { occurrenceDate: "2026-12-12", postedDate: "2026-12-16", amountInCents: 59_900 };
        api.confirm(INTERNET_ID, body).subscribe();
        const req = http.expectOne(`${BASE}/pagos-recurrentes/${INTERNET_ID}/confirmaciones`);
        expect(req.request.method).toBe("POST");
        expect(req.request.body).toEqual(body);
    });

    it("getMovement y updateMovement usan las rutas del movimiento de la cuenta", () => {
        const { api, http } = setup();
        api.getMovement(VISA_ID, MOVEMENT_ID).subscribe();
        const get = http.expectOne(`${BASE}/accounts/${VISA_ID}/movements/${MOVEMENT_ID}`);
        expect(get.request.method).toBe("GET");
        const body = {
            type: "EXPENSE" as const,
            amountInCents: 59_900,
            accountId: VISA_ID,
            description: "Internet",
            date: "2026-12-12T18:00:00.000Z",
            category: "UTILITIES" as const,
            postedDate: "2026-12-12",
        };
        api.updateMovement(VISA_ID, MOVEMENT_ID, body).subscribe();
        const put = http.expectOne(`${BASE}/accounts/${VISA_ID}/movements/${MOVEMENT_ID}`);
        expect(put.request.method).toBe("PUT");
        expect(put.request.body).toEqual(body);
    });
});
