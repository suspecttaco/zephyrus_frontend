import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { ANA_ID, GROUP_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import { categoryId, expense } from "./expense-fixtures";
import type { SplitExpenseBody } from "./expense-model";
import { ExpenseMutations } from "./expense-mutations.service";

const URL = "/api/v1/gastos/repartir";
const BODY: SplitExpenseBody = {
    groupId: GROUP_ID,
    categoryId: categoryId(1),
    description: "Despensa",
    amountInCents: 10_000,
    splitType: "equal",
    participants: [{ userId: LUIS_ID }],
};

function setup() {
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    return { mutations: TestBed.inject(ExpenseMutations), http: TestBed.inject(HttpTestingController) };
}

const body = (code: string, details?: { field: string; message: string }[]) => ({
    error: { code, message: "backend text", ...(details ? { details } : {}) },
});

const SCOPE = "gasto|a";
const KEY = /^[A-Za-z0-9_-]{8,64}$/;
const created = { status: 201, statusText: "Created" };

function keyOf(request: { request: { headers: { get(name: string): string | null } } }): string {
    return request.request.headers.get("Idempotency-Key") ?? "";
}

describe("ExpenseMutations.create", () => {
    it("201 devuelve created con el gasto y la petición lleva una clave válida de 36 caracteres", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY, SCOPE);
        const saved = expense();
        const request = http.expectOne(URL);
        expect(keyOf(request)).toHaveLength(36);
        expect(keyOf(request)).toMatch(KEY);
        request.flush(saved, created);
        expect(await pending).toEqual({ kind: "created", expense: saved });
    });

    it("200 de la repetición es el mismo éxito que el 201", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY, SCOPE);
        const saved = expense();
        http.expectOne(URL).flush(saved, { status: 200, statusText: "OK", headers: { "Idempotent-Replayed": "true" } });
        expect(await pending).toEqual({ kind: "created", expense: saved });
    });

    it.each([
        [403, "forbidden", "forbidden"],
        [404, "not_found", "gone"],
        [409, "conflict", "conflict"],
        [429, "too_many_requests", "throttled"],
        [500, "internal_server_error", "unknown"],
        [503, "service_unavailable", "unknown"],
    ])("%i produce %s", async (status, code, kind) => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY, SCOPE);
        http.expectOne(URL).flush(body(code), { status, statusText: "e" });
        expect((await pending).kind).toBe(kind);
    });

    it("400 con detalles devuelve invalid con el error original", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY, SCOPE);
        http.expectOne(URL).flush(
            body("invalid_request", [{ field: "description", message: "Must be at most 200 characters." }]),
            { status: 400, statusText: "e" },
        );
        const outcome = await pending;
        expect(outcome.kind).toBe("invalid");
        expect(outcome.kind === "invalid" && outcome.error.details[0]?.field).toBe("description");
    });

    it("400 por la clave llega como invalid con el detalle Idempotency-Key", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY, SCOPE);
        http.expectOne(URL).flush(
            body("invalid_request", [{ field: "Idempotency-Key", message: "The value is invalid." }]),
            { status: 400, statusText: "e" },
        );
        const outcome = await pending;
        expect(outcome.kind === "invalid" && outcome.error.details[0]?.field).toBe("Idempotency-Key");
    });

    it("422 con reason entrega la causa y el campo", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY, SCOPE);
        http.expectOne(URL).flush(
            body("unprocessable_entity", [
                { field: "participants.1.userId", reason: "not_a_member", message: "The user is not a member." },
            ] as never),
            { status: 422, statusText: "e" },
        );
        expect(await pending).toEqual({
            kind: "unprocessable",
            rejection: { reason: "not_a_member", field: "participants.1.userId" },
        });
    });

    it("422 sin details o con una reason desconocida entrega rejection null", async () => {
        const { mutations, http } = setup();
        const bare = mutations.create(BODY, SCOPE);
        http.expectOne(URL).flush(body("unprocessable_entity"), { status: 422, statusText: "e" });
        expect(await bare).toEqual({ kind: "unprocessable", rejection: null });
        const unknown = mutations.create(BODY, SCOPE);
        http.expectOne(URL).flush(
            body("unprocessable_entity", [{ field: "split", reason: "nueva", message: "m" }] as never),
            { status: 422, statusText: "e" },
        );
        expect(await unknown).toEqual({ kind: "unprocessable", rejection: null });
    });

    it("un error de red es resultado desconocido", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY, SCOPE);
        http.expectOne(URL).error(new ProgressEvent("error"));
        expect((await pending).kind).toBe("unknown");
    });

    it("dos llamadas simultáneas del mismo ámbito son una sola petición y la misma respuesta", async () => {
        const { mutations, http } = setup();
        const first = mutations.create(BODY, SCOPE);
        const second = mutations.create(BODY, SCOPE);
        http.expectOne(URL).flush(expense(), created);
        expect(await first).toBe(await second);
    });

    it("dos ámbitos distintos no comparten la petición ni la clave", async () => {
        const { mutations, http } = setup();
        const first = mutations.create(BODY, "gasto|a");
        const second = mutations.create(BODY, "gasto|b");
        const requests = http.match(URL);
        expect(requests).toHaveLength(2);
        expect(keyOf(requests[0])).not.toBe(keyOf(requests[1]));
        for (const request of requests) {
            request.flush(expense(), created);
        }
        await Promise.all([first, second]);
    });

    it("tras un resultado desconocido el mismo cuerpo repite la misma clave", async () => {
        const { mutations, http } = setup();
        const first = mutations.create(BODY, SCOPE);
        const firstRequest = http.expectOne(URL);
        const key = keyOf(firstRequest);
        firstRequest.error(new ProgressEvent("error"));
        await first;
        const second = mutations.create({ ...BODY }, SCOPE);
        const secondRequest = http.expectOne(URL);
        expect(keyOf(secondRequest)).toBe(key);
        secondRequest.flush(expense(), { status: 200, statusText: "OK" });
        expect((await second).kind).toBe("created");
    });

    it("un 5xx también conserva la clave para el reintento", async () => {
        const { mutations, http } = setup();
        const first = mutations.create(BODY, SCOPE);
        const firstRequest = http.expectOne(URL);
        const key = keyOf(firstRequest);
        firstRequest.flush(body("internal_server_error"), { status: 500, statusText: "e" });
        await first;
        const second = mutations.create(BODY, SCOPE);
        const secondRequest = http.expectOne(URL);
        expect(keyOf(secondRequest)).toBe(key);
        secondRequest.flush(expense(), created);
        await second;
    });

    const TWO: SplitExpenseBody = { ...BODY, participants: [{ userId: LUIS_ID }, { userId: ANA_ID }] };

    it.each<[string, SplitExpenseBody]>([
        ["el monto", { ...TWO, amountInCents: 10_001 }],
        ["la fecha", { ...TWO, date: "2026-12-10T18:00:00.000Z" }],
        ["el pagador", { ...TWO, paidBy: LUIS_ID }],
        ["un participante", { ...TWO, participants: [{ userId: LUIS_ID }] }],
        ["la descripción", { ...TWO, description: "Otra" }],
        ["el orden de los participantes", { ...TWO, participants: [{ userId: ANA_ID }, { userId: LUIS_ID }] }],
    ])("si cambia %s tras un resultado desconocido, la clave cambia", async (_label, changed) => {
        const { mutations, http } = setup();
        const first = mutations.create(TWO, SCOPE);
        const firstRequest = http.expectOne(URL);
        const key = keyOf(firstRequest);
        firstRequest.error(new ProgressEvent("error"));
        await first;
        const second = mutations.create(changed, SCOPE);
        const secondRequest = http.expectOne(URL);
        expect(keyOf(secondRequest)).not.toBe(key);
        secondRequest.flush(expense(), created);
        await second;
    });

    it.each([
        ["201", created, expense()],
        ["200", { status: 200, statusText: "OK" }, expense()],
        ["400", { status: 400, statusText: "e" }, body("invalid_request", [{ field: "description", message: "m" }])],
        ["409", { status: 409, statusText: "e" }, body("conflict")],
        ["422", { status: 422, statusText: "e" }, body("unprocessable_entity")],
        ["429", { status: 429, statusText: "e" }, body("too_many_requests")],
    ])("tras un resultado definitivo (%s) el siguiente envío usa otra clave", async (_label, init, payload) => {
        const { mutations, http } = setup();
        const first = mutations.create(BODY, SCOPE);
        const firstRequest = http.expectOne(URL);
        const key = keyOf(firstRequest);
        firstRequest.flush(payload, init);
        await first;
        const second = mutations.create(BODY, SCOPE);
        const secondRequest = http.expectOne(URL);
        expect(keyOf(secondRequest)).not.toBe(key);
        secondRequest.flush(expense(), created);
        await second;
    });

    it("olvidar el ámbito descarta la clave pendiente", async () => {
        const { mutations, http } = setup();
        const first = mutations.create(BODY, SCOPE);
        const firstRequest = http.expectOne(URL);
        const key = keyOf(firstRequest);
        firstRequest.error(new ProgressEvent("error"));
        await first;
        mutations.forget(SCOPE);
        const second = mutations.create(BODY, SCOPE);
        const secondRequest = http.expectOne(URL);
        expect(keyOf(secondRequest)).not.toBe(key);
        secondRequest.flush(expense(), created);
        await second;
    });

    it("tras terminar admite otra petición", async () => {
        const { mutations, http } = setup();
        const first = mutations.create(BODY, SCOPE);
        http.expectOne(URL).flush(expense(), created);
        await first;
        const second = mutations.create(BODY, SCOPE);
        http.expectOne(URL).flush(expense(), created);
        await second;
    });
});

describe("ExpenseMutations.update", () => {
    const URL_ID = "/api/v1/gastos/g1";

    it("200 devuelve updated con el gasto", async () => {
        const { mutations, http } = setup();
        const pending = mutations.update("g1", { description: "Nueva" });
        const saved = expense({ description: "Nueva" });
        const req = http.expectOne(URL_ID);
        expect(req.request.method).toBe("PATCH");
        req.flush(saved);
        expect(await pending).toEqual({ kind: "updated", expense: saved });
    });

    it.each([
        [403, "forbidden", "forbidden"],
        [404, "not_found", "gone"],
        [409, "conflict", "conflict"],
        [422, "unprocessable_entity", "unprocessable"],
        [500, "internal_server_error", "unknown"],
    ])("%i produce %s", async (status, code, kind) => {
        const { mutations, http } = setup();
        const pending = mutations.update("g1", { description: "Nueva" });
        http.expectOne(URL_ID).flush(body(code), { status, statusText: "e" });
        expect((await pending).kind).toBe(kind);
    });

    it("422 con reason entrega la causa del campo de edición", async () => {
        const { mutations, http } = setup();
        const pending = mutations.update("g1", { description: "Nueva" });
        http.expectOne(URL_ID).flush(
            body("unprocessable_entity", [
                { field: "split", reason: "split_mismatch", message: "The shares do not add up." },
            ] as never),
            { status: 422, statusText: "e" },
        );
        expect(await pending).toEqual({
            kind: "unprocessable",
            rejection: { reason: "split_mismatch", field: "split" },
        });
    });

    it("el PATCH no lleva Idempotency-Key", async () => {
        const { mutations, http } = setup();
        const pending = mutations.update("g1", { description: "Nueva" });
        const request = http.expectOne(URL_ID);
        expect(request.request.headers.has("Idempotency-Key")).toBe(false);
        request.flush(expense());
        await pending;
    });

    it("dos guardados simultáneos del mismo gasto son una sola petición", async () => {
        const { mutations, http } = setup();
        const first = mutations.update("g1", { description: "Nueva" });
        const second = mutations.update("g1", { description: "Nueva" });
        http.expectOne(URL_ID).flush(expense());
        expect(await first).toBe(await second);
    });
});

describe("ExpenseMutations.remove", () => {
    const URL_ID = "/api/v1/gastos/g1";

    it("204 devuelve removed", async () => {
        const { mutations, http } = setup();
        const pending = mutations.remove("g1");
        const req = http.expectOne(URL_ID);
        expect(req.request.method).toBe("DELETE");
        req.flush(null, { status: 204, statusText: "No Content" });
        expect(await pending).toEqual({ kind: "removed" });
    });

    it("409 por deudas del hogar devuelve conflict", async () => {
        const { mutations, http } = setup();
        const pending = mutations.remove("g1");
        http.expectOne(URL_ID).flush(body("conflict"), { status: 409, statusText: "e" });
        expect((await pending).kind).toBe("conflict");
    });

    it("dos borrados simultáneos del mismo gasto son una sola petición", async () => {
        const { mutations, http } = setup();
        const first = mutations.remove("g1");
        const second = mutations.remove("g1");
        http.expectOne(URL_ID).flush(null, { status: 204, statusText: "No Content" });
        expect(await first).toBe(await second);
    });
});
