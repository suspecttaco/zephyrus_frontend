import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import type { Observable } from "rxjs";
import { GROUP_ID } from "../groups/group-fixtures";
import { BalancesApi } from "./balances-api.service";

const BASE = `/api/v1/grupos/${GROUP_ID}`;

function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(BalancesApi), http: TestBed.inject(HttpTestingController) };
}

describe("BalancesApi", () => {
    it.each([
        ["nets", "balances"],
        ["plan", "deudas"],
        ["direct", "balance"],
        ["summary", "resumen"],
        ["myShare", "mi-parte"],
    ] as const)("%s pide GET %s sin parámetros", (method, path) => {
        const { api, http } = setup();
        const calls: Record<typeof method, () => Observable<unknown>> = {
            nets: () => api.nets(GROUP_ID),
            plan: () => api.plan(GROUP_ID),
            direct: () => api.direct(GROUP_ID),
            summary: () => api.summary(GROUP_ID),
            myShare: () => api.myShare(GROUP_ID),
        };
        calls[method]().subscribe();
        const request = http.expectOne(`${BASE}/${path}`);
        expect(request.request.method).toBe("GET");
        expect(request.request.params.keys()).toEqual([]);
        request.flush({ data: [] });
    });

    it("el detalle pide page y limit 20 y ningún filtro por omisión", () => {
        const { api, http } = setup();
        api.myShareDetail(GROUP_ID, { page: 1 }).subscribe();
        const request = http.expectOne((r) => r.url === `${BASE}/mi-parte/detalle`);
        expect(request.request.method).toBe("GET");
        expect(request.request.params.keys().sort()).toEqual(["limit", "page"]);
        expect(request.request.params.get("limit")).toBe("20");
        expect(request.request.params.get("page")).toBe("1");
        request.flush({ data: [], page: 1, limit: 20, total: 0, totalPages: 0 });
    });

    it("los filtros viajan solo cuando existen y nunca from, to ni type", () => {
        const { api, http } = setup();
        api.myShareDetail(GROUP_ID, {
            page: 3,
            origin: "PAYMENT",
            direction: "i_owe",
            counterpartyId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa1b2",
        }).subscribe();
        const request = http.expectOne((r) => r.url === `${BASE}/mi-parte/detalle`);
        expect(request.request.params.keys().sort()).toEqual([
            "counterpartyId",
            "direction",
            "limit",
            "origin",
            "page",
        ]);
        expect(request.request.params.get("origin")).toBe("PAYMENT");
        expect(request.request.params.get("direction")).toBe("i_owe");
        expect(request.request.params.get("page")).toBe("3");
        request.flush({ data: [], page: 3, limit: 20, total: 0, totalPages: 0 });
    });

    it("null en un filtro equivale a no enviarlo", () => {
        const { api, http } = setup();
        api.myShareDetail(GROUP_ID, { page: 1, origin: null, direction: null, counterpartyId: null }).subscribe();
        const request = http.expectOne((r) => r.url === `${BASE}/mi-parte/detalle`);
        expect(request.request.params.keys().sort()).toEqual(["limit", "page"]);
        request.flush({ data: [], page: 1, limit: 20, total: 0, totalPages: 0 });
    });

    it("el resumen no envía from ni to", () => {
        const { api, http } = setup();
        api.summary(GROUP_ID).subscribe();
        const request = http.expectOne(`${BASE}/resumen`);
        expect(request.request.params.has("from")).toBe(false);
        expect(request.request.params.has("to")).toBe(false);
        request.flush({ data: {} });
    });
});
