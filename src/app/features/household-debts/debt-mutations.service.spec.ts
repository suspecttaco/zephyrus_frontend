import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { GROUP_ID } from "@app/core/groups/group-fixtures";
import type { CreateDebtBody } from "@app/core/household-debts";
import {
    collection,
    DEBT_ID,
    debtIn,
    EXPENSE_ID,
    MARIANA_ID,
} from "@app/core/household-debts/household-debts-fixtures";
import { DebtMutations } from "./debt-mutations.service";

const URL = "/api/v1/deudas-hogar";
const FORMAT = /^[A-Za-z0-9_-]{8,64}$/;
const BODY: CreateDebtBody = {
    groupId: GROUP_ID,
    debtorId: MARIANA_ID,
    concept: "Súper",
    amountInCents: 4000,
    source: { type: "EXPENSE", expenseId: EXPENSE_ID },
};

function setup() {
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    return { mutations: TestBed.inject(DebtMutations), http: TestBed.inject(HttpTestingController) };
}

const failure = (code: string, details?: { field: string; message: string }[]) => ({
    error: { code, message: "backend text in english", ...(details ? { details } : {}) },
});

afterEach(() => {
    TestBed.resetTestingModule();
});

describe("DebtMutations", () => {
    it("crear: 201 devuelve la deuda y envía una Idempotency-Key válida", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY);
        const request = http.expectOne(URL);
        expect(request.request.headers.get("Idempotency-Key")).toMatch(FORMAT);
        expect(request.request.body).toEqual(BODY);
        request.flush(debtIn("ACTIVE"), { status: 201, statusText: "Created" });
        expect(await pending).toEqual({ kind: "done", debt: debtIn("ACTIVE") });
    });

    it("crear: la repetición idempotente (200) se trata como éxito", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY);
        http.expectOne(URL).flush(debtIn("ACTIVE"), { status: 200, statusText: "OK" });
        expect((await pending).kind).toBe("done");
    });

    it("cobrar: 201 devuelve la deuda y el cobro con su clave y cuerpo exactos", async () => {
        const { mutations, http } = setup();
        const pending = mutations.collect(DEBT_ID, 1000);
        const request = http.expectOne(`${URL}/${DEBT_ID}/cobros`);
        expect(request.request.body).toEqual({ amountInCents: 1000 });
        expect(request.request.headers.get("Idempotency-Key")).toMatch(FORMAT);
        const result = { debt: debtIn("ACTIVE"), collection: collection() };
        request.flush(result, { status: 201, statusText: "Created" });
        expect(await pending).toEqual({ kind: "done", ...result });
    });

    it.each([
        [
            "disputar",
            (m: DebtMutations) => m.dispute(DEBT_ID, "Monto duplicado"),
            "disputar",
            { reason: "Monto duplicado" },
        ],
        ["retirar", (m: DebtMutations) => m.withdraw(DEBT_ID), "retirar-disputa", {}],
        ["resolver", (m: DebtMutations) => m.resolve(DEBT_ID, "KEEP"), "resolver-disputa", { action: "KEEP" }],
        ["anular", (m: DebtMutations) => m.cancel(DEBT_ID), "anular", {}],
    ])("%s: 200 devuelve la deuda sin Idempotency-Key", async (_name, run, suffix, body) => {
        const { mutations, http } = setup();
        const pending = run(mutations);
        const request = http.expectOne(`${URL}/${DEBT_ID}/${suffix}`);
        expect(request.request.body).toEqual(body);
        expect(request.request.headers.has("Idempotency-Key")).toBe(false);
        request.flush(debtIn("DISPUTED"));
        expect(await pending).toEqual({ kind: "done", debt: debtIn("DISPUTED") });
    });

    it.each([
        [403, "forbidden", "forbidden"],
        [404, "not_found", "gone"],
        [409, "conflict", "conflict"],
        [422, "unprocessable_entity", "unprocessable"],
        [429, "too_many_requests", "throttled"],
        [500, "internal_server_error", "unknown"],
        [503, "service_unavailable", "unknown"],
    ])("%i produce %s", async (status, code, kind) => {
        const { mutations, http } = setup();
        const pending = mutations.cancel(DEBT_ID);
        http.expectOne(`${URL}/${DEBT_ID}/anular`).flush(failure(code), { status, statusText: "e" });
        expect((await pending).kind).toBe(kind);
    });

    it("400 con detalles es invalid y sin detalles es desconocido", async () => {
        const { mutations, http } = setup();
        const first = mutations.dispute(DEBT_ID, "x");
        http.expectOne(`${URL}/${DEBT_ID}/disputar`).flush(
            failure("invalid_request", [{ field: "reason", message: "Must be at least 1 characters." }]),
            { status: 400, statusText: "e" },
        );
        expect((await first).kind).toBe("invalid");
        const second = mutations.dispute(DEBT_ID, "x");
        http.expectOne(`${URL}/${DEBT_ID}/disputar`).flush(failure("invalid_request"), {
            status: 400,
            statusText: "e",
        });
        expect((await second).kind).toBe("unknown");
    });

    it("un fallo de red es desconocido y no se reenvía solo", async () => {
        const { mutations, http } = setup();
        const pending = mutations.collect(DEBT_ID, 500);
        http.expectOne(`${URL}/${DEBT_ID}/cobros`).error(new ProgressEvent("error"));
        expect((await pending).kind).toBe("unknown");
        http.expectNone(`${URL}/${DEBT_ID}/cobros`);
    });

    it("dos disparos de la misma acción comparten un solo POST", async () => {
        const { mutations, http } = setup();
        const first = mutations.collect(DEBT_ID, 500);
        const second = mutations.collect(DEBT_ID, 500);
        expect(second).toBe(first);
        http.expectOne(`${URL}/${DEBT_ID}/cobros`).flush(
            { debt: debtIn("ACTIVE"), collection: collection() },
            { status: 201, statusText: "C" },
        );
        await first;
        const cancel = mutations.cancel(DEBT_ID);
        void mutations.cancel(DEBT_ID);
        http.expectOne(`${URL}/${DEBT_ID}/anular`).flush(debtIn("CANCELLED"));
        await cancel;
    });

    it("crear: tras red o 500 el reintento repite la misma clave y tras un 201, un 409 o un cambio de monto la clave cambia", async () => {
        const { mutations, http } = setup();
        const keys: string[] = [];
        const send = async (body: CreateDebtBody, reply: (request: ReturnType<typeof http.expectOne>) => void) => {
            const pending = mutations.create(body);
            const request = http.expectOne(URL);
            keys.push(request.request.headers.get("Idempotency-Key") ?? "");
            reply(request);
            await pending;
        };
        await send(BODY, (request) => {
            request.error(new ProgressEvent("error"));
        });
        await send(BODY, (request) => {
            request.flush(failure("internal_server_error"), { status: 500, statusText: "e" });
        });
        expect(keys[1]).toBe(keys[0]);
        await send(BODY, (request) => {
            request.flush(debtIn("ACTIVE"), { status: 201, statusText: "Created" });
        });
        expect(keys[2]).toBe(keys[0]);
        await send(BODY, (request) => {
            request.flush(failure("conflict"), { status: 409, statusText: "e" });
        });
        expect(keys[3]).not.toBe(keys[0]);
        await send(BODY, (request) => {
            request.error(new ProgressEvent("error"));
        });
        await send({ ...BODY, amountInCents: 3000 }, (request) => {
            request.flush(debtIn("ACTIVE"), { status: 201, statusText: "Created" });
        });
        expect(keys[5]).not.toBe(keys[4]);
    });

    it("hogares distintos no comparten vuelo y el cuerpo conserva el hogar con que se envió", async () => {
        const { mutations, http } = setup();
        const other = "dddddddd-dddd-4ddd-8ddd-dddddddd0002";
        const first = mutations.create(BODY);
        const second = mutations.create({ ...BODY, groupId: other });
        const requests = http.match(URL);
        expect(requests.map((request) => (request.request.body as { groupId: string }).groupId)).toEqual([
            GROUP_ID,
            other,
        ]);
        requests.forEach((request) => {
            request.flush(debtIn("ACTIVE"), { status: 201, statusText: "C" });
        });
        await Promise.all([first, second]);
    });
});
