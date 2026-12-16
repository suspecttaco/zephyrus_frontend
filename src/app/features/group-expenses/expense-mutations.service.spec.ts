import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { GROUP_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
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

describe("ExpenseMutations.create", () => {
    it("201 devuelve created con el gasto", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY);
        const created = expense();
        http.expectOne(URL).flush(created, { status: 201, statusText: "Created" });
        expect(await pending).toEqual({ kind: "created", expense: created });
    });

    it.each([
        [403, "forbidden", "forbidden"],
        [404, "not_found", "gone"],
        [422, "unprocessable_entity", "unprocessable"],
        [429, "too_many_requests", "throttled"],
        [500, "internal_server_error", "unknown"],
        [503, "service_unavailable", "unknown"],
    ])("%i produce %s", async (status, code, kind) => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY);
        http.expectOne(URL).flush(body(code), { status, statusText: "e" });
        expect((await pending).kind).toBe(kind);
    });

    it("400 con detalles devuelve invalid con el error original", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY);
        http.expectOne(URL).flush(
            body("invalid_request", [{ field: "description", message: "Must be at most 200 characters." }]),
            {
                status: 400,
                statusText: "e",
            },
        );
        const outcome = await pending;
        expect(outcome.kind).toBe("invalid");
        expect(outcome.kind === "invalid" && outcome.error.details[0]?.field).toBe("description");
    });

    it("un error de red es resultado desconocido", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY);
        http.expectOne(URL).error(new ProgressEvent("error"));
        expect((await pending).kind).toBe("unknown");
    });

    it("dos llamadas simultáneas del mismo hogar son una sola petición y la misma respuesta", async () => {
        const { mutations, http } = setup();
        const first = mutations.create(BODY);
        const second = mutations.create(BODY);
        http.expectOne(URL).flush(expense(), { status: 201, statusText: "Created" });
        expect(await first).toBe(await second);
    });

    it("tras terminar admite otra petición", async () => {
        const { mutations, http } = setup();
        const first = mutations.create(BODY);
        http.expectOne(URL).flush(expense(), { status: 201, statusText: "Created" });
        await first;
        const second = mutations.create(BODY);
        http.expectOne(URL).flush(expense(), { status: 201, statusText: "Created" });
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

    it("el 409 de un alta sigue siendo desconocido: solo editar y borrar lo tratan como conflicto", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY);
        http.expectOne(URL).flush(body("conflict"), { status: 409, statusText: "e" });
        expect((await pending).kind).toBe("unknown");
    });

    it("dos borrados simultáneos del mismo gasto son una sola petición", async () => {
        const { mutations, http } = setup();
        const first = mutations.remove("g1");
        const second = mutations.remove("g1");
        http.expectOne(URL_ID).flush(null, { status: 204, statusText: "No Content" });
        expect(await first).toBe(await second);
    });
});
