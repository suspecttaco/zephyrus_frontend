import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { authInterceptor, AuthService } from "@app/core/auth";
import { ANA_ID, contact, contactPage, DEBIT_ID, DEBT_ACTIVE, MOVEMENT_ID, SOFIA_ID } from "./people-fixtures";
import { PeopleApi } from "./people-api.service";

const BASE = "/api/v1";

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { accessToken: () => "aaa.bbb.ccc", handleUnauthorized: vi.fn() } },
        ],
    });
    return { api: TestBed.inject(PeopleApi), http: TestBed.inject(HttpTestingController) };
}

function query(request: { request: { params: { keys(): string[]; get(key: string): string | null } } }) {
    return Object.fromEntries(request.request.params.keys().map((key) => [key, request.request.params.get(key)]));
}

describe("PeopleApi: personas", () => {
    it("contacts pide GET /contactos con orden por nombre y 20 por página", () => {
        const { api, http } = setup();
        api.contacts({ estado: "ACTIVE", page: 1 }).subscribe();
        const req = http.expectOne((r) => r.url === `${BASE}/contactos`);
        expect(req.request.method).toBe("GET");
        expect(query(req)).toEqual({ estado: "ACTIVE", sortBy: "name", order: "asc", limit: "20", page: "1" });
        expect(req.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
    });

    it("contacts envía buscar solo con texto y estado ARCHIVED", () => {
        const { api, http } = setup();
        api.contacts({ estado: "ARCHIVED", buscar: "eva", page: 3 }).subscribe();
        const req = http.expectOne((r) => r.url === `${BASE}/contactos`);
        expect(query(req)).toMatchObject({ estado: "ARCHIVED", buscar: "eva", page: "3" });
        api.contacts({ estado: "ACTIVE", buscar: "", page: 1 }).subscribe();
        const other = http.expectOne((r) => r.url === `${BASE}/contactos`);
        expect(other.request.params.has("buscar")).toBe(false);
    });

    it("activePeople pide una segunda página solo si hay más de 100", () => {
        const { api, http } = setup();
        const seen: number[] = [];
        api.activePeople().subscribe((list) => seen.push(list.length));
        http.expectOne((r) => r.url === `${BASE}/contactos`).flush(
            contactPage([contact()], { totalPages: 2, limit: 100 }),
        );
        const second = http.expectOne((r) => r.url === `${BASE}/contactos` && r.params.get("page") === "2");
        expect(second.request.params.get("limit")).toBe("100");
        second.flush(contactPage([contact({ id: ANA_ID })], { page: 2, totalPages: 2, limit: 100 }));
        expect(seen).toEqual([2]);

        api.activePeople().subscribe((list) => seen.push(list.length));
        http.expectOne((r) => r.url === `${BASE}/contactos`).flush(contactPage([contact()], { limit: 100 }));
        http.expectNone((r) => r.url === `${BASE}/contactos`);
        expect(seen).toEqual([2, 1]);
    });

    it("contact, createContact y updateContact usan GET, POST y PATCH", () => {
        const { api, http } = setup();
        api.contact(SOFIA_ID).subscribe();
        expect(http.expectOne(`${BASE}/contactos/${SOFIA_ID}`).request.method).toBe("GET");
        api.createContact({ name: "Ana" }).subscribe();
        const created = http.expectOne(`${BASE}/contactos`);
        expect(created.request.method).toBe("POST");
        expect(created.request.body).toEqual({ name: "Ana" });
        expect(created.request.headers.has("Idempotency-Key")).toBe(false);
        api.updateContact(SOFIA_ID, { email: null }).subscribe();
        const patched = http.expectOne(`${BASE}/contactos/${SOFIA_ID}`);
        expect(patched.request.method).toBe("PATCH");
        expect(patched.request.body).toEqual({ email: null });
    });

    it("archivar y restaurar envían POST con cuerpo vacío y eliminar un DELETE, sin clave", () => {
        const { api, http } = setup();
        api.archive(SOFIA_ID).subscribe();
        const archived = http.expectOne(`${BASE}/contactos/${SOFIA_ID}/archivar`);
        expect(archived.request.method).toBe("POST");
        expect(archived.request.body).toEqual({});
        api.restore(SOFIA_ID).subscribe();
        const restored = http.expectOne(`${BASE}/contactos/${SOFIA_ID}/restaurar`);
        expect(restored.request.body).toEqual({});
        api.removeContact(SOFIA_ID).subscribe();
        const removed = http.expectOne(`${BASE}/contactos/${SOFIA_ID}`);
        expect(removed.request.method).toBe("DELETE");
        for (const req of [archived, restored, removed]) {
            expect(req.request.headers.has("Idempotency-Key")).toBe(false);
        }
    });
});

describe("PeopleApi: deudas", () => {
    it("summary pide GET /deudas-personales/resumen", () => {
        const { api, http } = setup();
        api.summary().subscribe();
        const req = http.expectOne(`${BASE}/deudas-personales/resumen`);
        expect(req.request.method).toBe("GET");
    });

    it("debts ordena de más reciente a más antigua y omite estado y persona sin filtro", () => {
        const { api, http } = setup();
        api.debts({ page: 1 }).subscribe();
        const plain = http.expectOne((r) => r.url === `${BASE}/deudas-personales`);
        expect(query(plain)).toEqual({ sortBy: "createdAt", order: "desc", limit: "20", page: "1" });
        api.debts({ estado: "ACTIVE", contactId: SOFIA_ID, page: 2 }).subscribe();
        const filtered = http.expectOne((r) => r.url === `${BASE}/deudas-personales`);
        expect(query(filtered)).toMatchObject({ estado: "ACTIVE", contactId: SOFIA_ID, page: "2", order: "desc" });
    });

    it("debts envía cuentaId solo cuando hay cuenta", () => {
        const { api, http } = setup();
        api.debts({ estado: "ACTIVE", cuentaId: DEBIT_ID, page: 1 }).subscribe();
        const req = http.expectOne((r) => r.url === `${BASE}/deudas-personales`);
        expect(query(req)).toMatchObject({ estado: "ACTIVE", cuentaId: DEBIT_ID });
        api.debts({ page: 1 }).subscribe();
        expect(query(http.expectOne((r) => r.url === `${BASE}/deudas-personales`))).not.toHaveProperty("cuentaId");
    });

    it("debts admite limit 1 para contar las abiertas de una persona", () => {
        const { api, http } = setup();
        api.debts({ estado: "ACTIVE", contactId: SOFIA_ID, page: 1, limit: 1 }).subscribe();
        const req = http.expectOne((r) => r.url === `${BASE}/deudas-personales`);
        expect(req.request.params.get("limit")).toBe("1");
    });

    it("debt y collections: sin sortBy en los cobros", () => {
        const { api, http } = setup();
        api.debt(DEBT_ACTIVE).subscribe();
        expect(http.expectOne(`${BASE}/deudas-personales/${DEBT_ACTIVE}`).request.method).toBe("GET");
        api.collections(DEBT_ACTIVE, 2).subscribe();
        const req = http.expectOne((r) => r.url === `${BASE}/deudas-personales/${DEBT_ACTIVE}/cobros`);
        expect(query(req)).toEqual({ page: "2", limit: "20" });
        expect(req.request.params.has("sortBy")).toBe(false);
    });

    it("createDebt envía POST con el cuerpo y la clave de idempotencia", () => {
        const { api, http } = setup();
        const body = {
            contactId: SOFIA_ID,
            concept: "Cena",
            amountInCents: 30_000,
            source: { type: "MOVEMENT" as const, movementId: MOVEMENT_ID },
        };
        api.createDebt(body, "clave-0001-aaaa").subscribe();
        const req = http.expectOne(`${BASE}/deudas-personales`);
        expect(req.request.method).toBe("POST");
        expect(req.request.body).toEqual(body);
        expect(req.request.headers.get("Idempotency-Key")).toBe("clave-0001-aaaa");
    });

    it("collect envía POST …/cobros con cuerpo y clave; anular lleva cuerpo vacío y sin clave", () => {
        const { api, http } = setup();
        api.collect(
            DEBT_ACTIVE,
            { amountInCents: 1_000, accountId: SOFIA_ID, note: "efectivo" },
            "clave-0002-bbbb",
        ).subscribe();
        const collected = http.expectOne(`${BASE}/deudas-personales/${DEBT_ACTIVE}/cobros`);
        expect(collected.request.method).toBe("POST");
        expect(collected.request.body).toEqual({ amountInCents: 1_000, accountId: SOFIA_ID, note: "efectivo" });
        expect(collected.request.headers.get("Idempotency-Key")).toBe("clave-0002-bbbb");
        api.cancelDebt(DEBT_ACTIVE).subscribe();
        const cancelled = http.expectOne(`${BASE}/deudas-personales/${DEBT_ACTIVE}/anular`);
        expect(cancelled.request.method).toBe("POST");
        expect(cancelled.request.body).toEqual({});
        expect(cancelled.request.headers.has("Idempotency-Key")).toBe(false);
    });
});

describe("PeopleApi: cobro agrupado", () => {
    it("receivable pide GET /contactos/{id}/por-cobrar y collectContact publica con la clave", () => {
        const { api, http } = setup();
        api.receivable(SOFIA_ID).subscribe();
        expect(http.expectOne(`${BASE}/contactos/${SOFIA_ID}/por-cobrar`).request.method).toBe("GET");
        const body = { accountId: DEBIT_ID, amountInCents: 100, snapshot: "a".repeat(64) };
        api.collectContact(SOFIA_ID, body, "clave-de-prueba").subscribe();
        const post = http.expectOne(`${BASE}/contactos/${SOFIA_ID}/cobros`);
        expect(post.request.method).toBe("POST");
        expect(post.request.body).toEqual(body);
        expect(post.request.headers.get("Idempotency-Key")).toBe("clave-de-prueba");
    });
});
