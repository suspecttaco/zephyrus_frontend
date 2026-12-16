import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { ANA_ID, GROUP_ID, OTHER_GROUP_ID } from "@app/core/groups/group-fixtures";
import { MARIANA_ID, SETTLEMENT_ID, settlement, settlementIn } from "@app/core/settlements/settlements-fixtures";
import { SettlementMutations } from "./settlement-mutations.service";

const URL = "/api/v1/liquidaciones";
const BODY = { groupId: GROUP_ID, fromUserId: MARIANA_ID, toUserId: ANA_ID, amountInCents: 4000 };

function setup() {
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    return { mutations: TestBed.inject(SettlementMutations), http: TestBed.inject(HttpTestingController) };
}

const failure = (code: string, details?: { field: string; message: string }[]) => ({
    error: { code, message: "backend text in english", ...(details ? { details } : {}) },
});

describe("SettlementMutations", () => {
    it("saldar: 201 devuelve el resultado con lo que queda por saldar", async () => {
        const { mutations, http } = setup();
        const pending = mutations.settle(BODY);
        const result = { ...settlementIn("VERIFIED_SETTLED"), remainingInCents: 1500 };
        http.expectOne(`${URL}/saldar`).flush(result, { status: 201, statusText: "Created" });
        expect(await pending).toEqual({ kind: "done", settlement: result });
    });

    it("crear: 201 devuelve la liquidación", async () => {
        const { mutations, http } = setup();
        const pending = mutations.create(BODY);
        http.expectOne(URL).flush(settlement(), { status: 201, statusText: "Created" });
        expect(await pending).toEqual({ kind: "done", settlement: settlement() });
    });

    it("transición: 200 devuelve la liquidación en el nuevo estado", async () => {
        const { mutations, http } = setup();
        const pending = mutations.transition(SETTLEMENT_ID, "notify");
        http.expectOne(`${URL}/${SETTLEMENT_ID}/notificada`).flush(settlementIn("NOTIFIED"));
        expect(await pending).toEqual({ kind: "done", settlement: settlementIn("NOTIFIED") });
    });

    it("eliminar: 204 es done", async () => {
        const { mutations, http } = setup();
        const pending = mutations.remove(SETTLEMENT_ID);
        http.expectOne(`${URL}/${SETTLEMENT_ID}`).flush(null, { status: 204, statusText: "No Content" });
        expect(await pending).toEqual({ kind: "done" });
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
        const pending = mutations.settle(BODY);
        http.expectOne(`${URL}/saldar`).flush(failure(code), { status, statusText: "e" });
        expect((await pending).kind).toBe(kind);
    });

    it("400 con detalles es invalid y sin detalles es desconocido", async () => {
        const { mutations, http } = setup();
        const first = mutations.create(BODY);
        http.expectOne(URL).flush(
            failure("invalid_request", [{ field: "notes", message: "Must be at most 1000 characters." }]),
            { status: 400, statusText: "e" },
        );
        const invalid = await first;
        expect(invalid.kind).toBe("invalid");
        const second = mutations.create(BODY);
        http.expectOne(URL).flush(failure("invalid_request"), { status: 400, statusText: "e" });
        expect((await second).kind).toBe("unknown");
    });

    it("un fallo de red es desconocido y no se reenvía solo", async () => {
        const { mutations, http } = setup();
        const pending = mutations.settle(BODY);
        http.expectOne(`${URL}/saldar`).error(new ProgressEvent("error"));
        expect((await pending).kind).toBe("unknown");
        http.expectNone(`${URL}/saldar`);
    });

    it("dos disparos del mismo saldo comparten un solo POST", async () => {
        const { mutations, http } = setup();
        const first = mutations.settle(BODY);
        const second = mutations.settle(BODY);
        expect(second).toBe(first);
        const request = http.expectOne(`${URL}/saldar`);
        request.flush({ ...settlementIn("VERIFIED_SETTLED"), remainingInCents: 0 }, { status: 201, statusText: "C" });
        await first;
        const third = mutations.settle(BODY);
        http.expectOne(`${URL}/saldar`).flush(failure("conflict"), { status: 409, statusText: "e" });
        expect((await third).kind).toBe("conflict");
    });

    it("hogares distintos no comparten vuelo y el cuerpo conserva el hogar con que se envió", async () => {
        const { mutations, http } = setup();
        const first = mutations.create(BODY);
        const other = mutations.create({ ...BODY, groupId: OTHER_GROUP_ID });
        const requests = http.match(URL);
        expect(requests.map((request) => (request.request.body as { groupId: string }).groupId)).toEqual([
            GROUP_ID,
            OTHER_GROUP_ID,
        ]);
        requests.forEach((request) => {
            request.flush(settlement(), { status: 201, statusText: "C" });
        });
        await Promise.all([first, other]);
    });

    it("dos transiciones de la misma liquidación comparten un solo PATCH y dos eliminaciones un solo DELETE", async () => {
        const { mutations, http } = setup();
        const first = mutations.transition(SETTLEMENT_ID, "verify");
        void mutations.transition(SETTLEMENT_ID, "verify");
        http.expectOne(`${URL}/${SETTLEMENT_ID}/verificada_liquidada`).flush(settlementIn("VERIFIED_SETTLED"));
        await first;
        const removal = mutations.remove(SETTLEMENT_ID);
        void mutations.remove(SETTLEMENT_ID);
        http.expectOne(`${URL}/${SETTLEMENT_ID}`).flush(null, { status: 204, statusText: "No Content" });
        await removal;
    });
});
