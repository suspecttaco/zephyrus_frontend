import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { MOVEMENT_ID, SOFIA_ID, DEBT_ACTIVE, contact, debt, partialDebt, collection } from "./people-fixtures";
import { PeopleMutations } from "./people-mutations.service";

const BASE = "/api/v1";
const FORMAT = /^[A-Za-z0-9_-]{8,64}$/;
const DEBIT = "b2000000-0000-4000-8000-000000000001";

function setup() {
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    return { mutations: TestBed.inject(PeopleMutations), http: TestBed.inject(HttpTestingController) };
}

function failure(status: number, code = "internal_server_error", details?: unknown[]) {
    return {
        body: { error: { code, message: "backend text in english", ...(details ? { details } : {}) } },
        init: { status, statusText: "e" },
    };
}

const BODY = {
    contactId: SOFIA_ID,
    concept: "Cena",
    amountInCents: 30_000,
    source: { type: "MOVEMENT" as const, movementId: MOVEMENT_ID },
};

describe("PeopleMutations: un solo vuelo", () => {
    it("dos altas de persona con la primera en vuelo comparten una sola petición", async () => {
        const { mutations, http } = setup();
        const first = mutations.createContact({ name: "Ana" });
        const second = mutations.createContact({ name: "Ana" });
        const req = http.expectOne(`${BASE}/contactos`);
        req.flush(contact());
        expect(await first).toEqual({ kind: "done", contact: contact() });
        expect(await second).toBe(await first);
        http.expectNone(`${BASE}/contactos`);
    });

    it("archivar, restaurar, eliminar, editar y anular son un solo vuelo cada uno", async () => {
        const { mutations, http } = setup();
        const calls = [
            mutations.archive(SOFIA_ID),
            mutations.archive(SOFIA_ID),
            mutations.restore(SOFIA_ID),
            mutations.restore(SOFIA_ID),
            mutations.remove(SOFIA_ID),
            mutations.remove(SOFIA_ID),
            mutations.updateContact(SOFIA_ID, { name: "X" }),
            mutations.updateContact(SOFIA_ID, { name: "X" }),
            mutations.cancel(DEBT_ACTIVE),
            mutations.cancel(DEBT_ACTIVE),
        ];
        http.expectOne(`${BASE}/contactos/${SOFIA_ID}/archivar`).flush(contact());
        http.expectOne(`${BASE}/contactos/${SOFIA_ID}/restaurar`).flush(contact());
        http.expectOne((r) => r.method === "DELETE").flush(null, { status: 204, statusText: "No Content" });
        http.expectOne((r) => r.method === "PATCH").flush(contact());
        http.expectOne(`${BASE}/deudas-personales/${DEBT_ACTIVE}/anular`).flush(debt({ status: "CANCELLED" }));
        const results = await Promise.all(calls);
        expect(results.map((r) => r.kind)).toEqual(Array(10).fill("done"));
    });

    it("tras terminar se puede volver a enviar", async () => {
        const { mutations, http } = setup();
        const first = mutations.archive(SOFIA_ID);
        http.expectOne(`${BASE}/contactos/${SOFIA_ID}/archivar`).flush(contact());
        await first;
        const again = mutations.archive(SOFIA_ID);
        http.expectOne(`${BASE}/contactos/${SOFIA_ID}/archivar`).flush(contact());
        await again;
    });
});

describe("PeopleMutations: clasificación", () => {
    async function outcomeOf(status: number, code?: string, details?: unknown[]) {
        TestBed.resetTestingModule();
        const { mutations, http } = setup();
        const promise = mutations.archive(SOFIA_ID);
        const { body, init } = failure(status, code, details);
        http.expectOne(`${BASE}/contactos/${SOFIA_ID}/archivar`).flush(body, init);
        return promise;
    }

    it("400 con detalles es invalid y sin detalles es desconocido", async () => {
        expect((await outcomeOf(400, "invalid_request", [{ field: "name", message: "Required." }])).kind).toBe(
            "invalid",
        );
        expect((await outcomeOf(400, "invalid_request")).kind).toBe("unknown");
    });

    it.each([
        [403, "forbidden", "forbidden"],
        [404, "not_found", "gone"],
        [409, "conflict", "conflict"],
        [422, "unprocessable_entity", "unprocessable"],
        [429, "too_many_requests", "throttled"],
        [500, "internal_server_error", "unknown"],
        [503, "service_unavailable", "unknown"],
    ])("%s se clasifica como %s", async (status, code, expected) => {
        expect((await outcomeOf(status, code)).kind).toBe(expected);
    });

    it("409 de fondos y de crédito traen el disponible", async () => {
        const funds = await outcomeOf(409, "insufficient_funds", [
            { field: "amountInCents", message: "x", availableInCents: 1_500 },
        ]);
        expect(funds).toMatchObject({ kind: "funds", availableInCents: 1_500 });
        const credit = await outcomeOf(409, "credit_limit_exceeded", [
            { field: "amountInCents", message: "x", availableInCents: 900 },
        ]);
        expect(credit).toMatchObject({ kind: "funds", availableInCents: 900 });
    });

    it("la red caída es desconocida", async () => {
        const { mutations, http } = setup();
        const promise = mutations.archive(SOFIA_ID);
        http.expectOne(`${BASE}/contactos/${SOFIA_ID}/archivar`).error(new ProgressEvent("error"));
        expect((await promise).kind).toBe("unknown");
    });
});

describe("PeopleMutations: clave de idempotencia", () => {
    it("cada alta y cada cobro llevan una clave con el formato del servidor", async () => {
        const { mutations, http } = setup();
        const created = mutations.createDebt(BODY);
        const req = http.expectOne(`${BASE}/deudas-personales`);
        expect(req.request.headers.get("Idempotency-Key")).toMatch(FORMAT);
        expect(req.request.headers.get("Idempotency-Key")).toHaveLength(36);
        req.flush(debt());
        await created;
        const collected = mutations.collect(DEBT_ACTIVE, { amountInCents: 1_000, accountId: SOFIA_ID });
        const collectReq = http.expectOne(`${BASE}/deudas-personales/${DEBT_ACTIVE}/cobros`);
        expect(collectReq.request.headers.get("Idempotency-Key")).toMatch(FORMAT);
        collectReq.flush({ collection: collection(), debt: partialDebt() });
        expect(await collected).toMatchObject({ kind: "done", debt: partialDebt() });
    });

    async function keysOf(attempts: { send: (m: PeopleMutations) => Promise<unknown>; url: string; status: number }[]) {
        const { mutations, http } = setup();
        const keys: (string | null)[] = [];
        for (const attempt of attempts) {
            const promise = attempt.send(mutations);
            const req = http.expectOne((r) => r.url === `${BASE}${attempt.url}`);
            keys.push(req.request.headers.get("Idempotency-Key"));
            const { body, init } = failure(attempt.status);
            req.flush(body, init);
            await promise;
        }
        return keys;
    }

    it("tras un resultado desconocido el reintento con el mismo cuerpo repite la clave", async () => {
        const send = (m: PeopleMutations) => m.createDebt(BODY);
        const keys = await keysOf([
            { send, url: "/deudas-personales", status: 500 },
            { send, url: "/deudas-personales", status: 500 },
        ]);
        expect(keys[0]).toBe(keys[1]);
    });

    it("tras un resultado definitivo la clave es nueva", async () => {
        const send = (m: PeopleMutations) => m.createDebt(BODY);
        const keys = await keysOf([
            { send, url: "/deudas-personales", status: 409 },
            { send, url: "/deudas-personales", status: 409 },
        ]);
        expect(keys[0]).not.toBe(keys[1]);
    });

    it("tras un desconocido con otro cuerpo la clave es nueva", async () => {
        const keys = await keysOf([
            { send: (m) => m.createDebt(BODY), url: "/deudas-personales", status: 500 },
            { send: (m) => m.createDebt({ ...BODY, amountInCents: 1_000 }), url: "/deudas-personales", status: 500 },
        ]);
        expect(keys[0]).not.toBe(keys[1]);
    });

    it("el cobro repite la clave solo tras desconocido y la renueva tras un 201", async () => {
        const { mutations, http } = setup();
        const body = { amountInCents: 1_000, accountId: SOFIA_ID };
        const keys: (string | null)[] = [];
        for (const step of ["network", "network", "ok", "ok"] as const) {
            const promise = mutations.collect(DEBT_ACTIVE, body);
            const req = http.expectOne(`${BASE}/deudas-personales/${DEBT_ACTIVE}/cobros`);
            keys.push(req.request.headers.get("Idempotency-Key"));
            if (step === "network") {
                req.error(new ProgressEvent("error"));
            } else {
                req.flush({ collection: collection(), debt: partialDebt() });
            }
            await promise;
        }
        expect(keys[0]).toBe(keys[1]);
        expect(keys[2]).toBe(keys[1]);
        expect(keys[3]).not.toBe(keys[2]);
    });

    it("las acciones sin clave no la envían", async () => {
        const { mutations, http } = setup();
        const promise = mutations.createContact({ name: "Ana" });
        const req = http.expectOne(`${BASE}/contactos`);
        expect(req.request.headers.has("Idempotency-Key")).toBe(false);
        req.flush(contact());
        await promise;
    });
});

describe("PeopleMutations: cobro agrupado", () => {
    const body = { accountId: DEBIT, amountInCents: 500, snapshot: "a".repeat(64) };
    const url = `${BASE}/contactos/${SOFIA_ID}/cobros`;

    it("un cuerpo distinto con el primero en vuelo va aparte y no le quita la clave", async () => {
        const { mutations, http } = setup();
        const other = { ...body, amountInCents: 700 };
        const first = mutations.collectContact(SOFIA_ID, body);
        void mutations.collectContact(SOFIA_ID, other);
        const [a, b] = http.match(url);
        expect([a.request.body, b.request.body]).toEqual([body, other]);
        const key = a.request.headers.get("Idempotency-Key");
        expect(b.request.headers.get("Idempotency-Key")).not.toBe(key);
        const lost = failure(500);
        a.flush(lost.body, lost.init);
        await first;
        void mutations.collectContact(SOFIA_ID, body);
        expect(http.expectOne(url).request.headers.get("Idempotency-Key")).toBe(key);
    });

    it("un solo vuelo, cabecera de idempotencia y misma clave solo tras un resultado desconocido", async () => {
        const { mutations, http } = setup();
        const first = mutations.collectContact(SOFIA_ID, body);
        const second = mutations.collectContact(SOFIA_ID, body);
        const request = http.expectOne(url);
        const key = request.request.headers.get("Idempotency-Key");
        expect(key).toMatch(FORMAT);
        expect(request.request.body).toEqual(body);
        const lost = failure(500);
        request.flush(lost.body, lost.init);
        expect((await first).kind).toBe("unknown");
        expect(await second).toBe(await first);

        const retry = mutations.collectContact(SOFIA_ID, body);
        const again = http.expectOne(url);
        expect(again.request.headers.get("Idempotency-Key")).toBe(key);
        const result = { accountId: DEBIT, amountInCents: 500, collections: [], debts: [] };
        again.flush(result);
        expect(await retry).toEqual({ kind: "done", result });

        void mutations.collectContact(SOFIA_ID, body);
        const next = http.expectOne(url);
        expect(next.request.headers.get("Idempotency-Key")).not.toBe(key);
        next.flush(result);
    });
});
