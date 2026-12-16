import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { ANA_ID, GROUP_ID } from "../groups/group-fixtures";
import { SettlementsApi } from "./settlements-api.service";
import { MARIANA_ID, SETTLEMENT_ID } from "./settlements-fixtures";
import type { TransitionAction } from "./settlements-model";

const URL = "/api/v1/liquidaciones";

function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(SettlementsApi), http: TestBed.inject(HttpTestingController) };
}

const BODY = { groupId: GROUP_ID, fromUserId: MARIANA_ID, toUserId: ANA_ID, amountInCents: 4000 };

function paramsOf(request: { request: { params: { keys(): string[]; get(key: string): string | null } } }) {
    return Object.fromEntries(request.request.params.keys().map((key) => [key, request.request.params.get(key)]));
}

describe("SettlementsApi", () => {
    it("la lista pide pendientes, createdAt descendente, 20 por página y ningún filtro de persona", () => {
        const { api, http } = setup();
        api.list(GROUP_ID, { page: 1, pending: true }).subscribe();
        const request = http.expectOne((r) => r.url === URL);
        expect(request.request.method).toBe("GET");
        expect(paramsOf(request)).toEqual({
            grupo: GROUP_ID,
            pendiente: "true",
            sortBy: "createdAt",
            order: "desc",
            limit: "20",
            page: "1",
        });
        request.flush({ data: [], page: 1, limit: 20, total: 0, totalPages: 0 });
    });

    it("las cerradas piden pendiente=false y los filtros de persona viajan de uno en uno, sin status", () => {
        const { api, http } = setup();
        api.list(GROUP_ID, { page: 3, pending: false, fromUserId: MARIANA_ID }).subscribe();
        const from = http.expectOne((r) => r.url === URL);
        expect(paramsOf(from)).toMatchObject({ pendiente: "false", page: "3", fromUserId: MARIANA_ID });
        expect(from.request.params.has("toUserId")).toBe(false);
        expect(from.request.params.has("status")).toBe(false);
        from.flush({ data: [], page: 3, limit: 20, total: 0, totalPages: 0 });

        api.list(GROUP_ID, { page: 1, pending: true, toUserId: ANA_ID }).subscribe();
        const to = http.expectOne((r) => r.url === URL);
        expect(paramsOf(to)).toMatchObject({ toUserId: ANA_ID });
        expect(to.request.params.has("fromUserId")).toBe(false);
        expect(to.request.params.has("status")).toBe(false);
        to.flush({ data: [], page: 1, limit: 20, total: 0, totalPages: 0 });
    });

    it("get e historial usan el alias con el id", () => {
        const { api, http } = setup();
        api.get(SETTLEMENT_ID).subscribe();
        const get = http.expectOne(`${URL}/${SETTLEMENT_ID}`);
        expect(get.request.method).toBe("GET");
        get.flush({});
        api.history(SETTLEMENT_ID).subscribe();
        const history = http.expectOne(`${URL}/${SETTLEMENT_ID}/historial`);
        expect(history.request.method).toBe("GET");
        expect(history.request.params.keys()).toEqual([]);
        history.flush({ data: [] });
    });

    it("crear y saldar envían el cuerpo tal cual a su ruta", () => {
        const { api, http } = setup();
        api.create(BODY).subscribe();
        const create = http.expectOne(URL);
        expect(create.request.method).toBe("POST");
        expect(create.request.body).toEqual(BODY);
        create.flush({});
        api.settle({ ...BODY, notes: "Efectivo" }).subscribe();
        const settle = http.expectOne(`${URL}/saldar`);
        expect(settle.request.method).toBe("POST");
        expect(settle.request.body).toEqual({ ...BODY, notes: "Efectivo" });
        settle.flush({});
    });

    it.each([
        ["notify", "notificada"],
        ["declare", "pagada_en_revision"],
        ["verify", "verificada_liquidada"],
        ["reject", "calculada_pendiente"],
        ["cancel", "anulada"],
    ] as [TransitionAction, string][])("%s hace PATCH a /%s con cuerpo vacío si no hay nota", (action, suffix) => {
        const { api, http } = setup();
        api.transition(SETTLEMENT_ID, action).subscribe();
        const request = http.expectOne(`${URL}/${SETTLEMENT_ID}/${suffix}`);
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual({});
        request.flush({});
    });

    it("la nota viaja solo si existe y nunca vacía", () => {
        const { api, http } = setup();
        api.transition(SETTLEMENT_ID, "declare", "Transferencia 123").subscribe();
        const withNote = http.expectOne(`${URL}/${SETTLEMENT_ID}/pagada_en_revision`);
        expect(withNote.request.body).toEqual({ notes: "Transferencia 123" });
        withNote.flush({});
        api.transition(SETTLEMENT_ID, "declare", "").subscribe();
        const empty = http.expectOne(`${URL}/${SETTLEMENT_ID}/pagada_en_revision`);
        expect(empty.request.body).toEqual({});
        empty.flush({});
    });

    it("eliminar hace DELETE sin cuerpo", () => {
        const { api, http } = setup();
        api.remove(SETTLEMENT_ID).subscribe();
        const request = http.expectOne(`${URL}/${SETTLEMENT_ID}`);
        expect(request.request.method).toBe("DELETE");
        request.flush(null, { status: 204, statusText: "No Content" });
    });
});
