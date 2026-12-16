import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { NotificationsApi } from "./notifications-api.service";

const URL = "/api/v1/notificaciones";

function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(NotificationsApi), http: TestBed.inject(HttpTestingController) };
}

const paramsOf = (request: { request: { params: { keys(): string[]; get(key: string): string | null } } }) =>
    Object.fromEntries(request.request.params.keys().map((key) => [key, request.request.params.get(key)]));

describe("NotificationsApi", () => {
    it("la lista pide la página con 20 por omisión y ni filtro de lectura sin él", () => {
        const { api, http } = setup();
        api.list({ page: 1 }).subscribe();
        const request = http.expectOne((r) => r.url === URL);
        expect(request.request.method).toBe("GET");
        expect(paramsOf(request)).toEqual({ page: "1", limit: "20" });
        request.flush({});
        http.verify();
    });

    it("leida viaja como texto true o false y el límite se puede cambiar", () => {
        const { api, http } = setup();
        api.list({ leida: false, page: 2 }).subscribe();
        const unread = http.expectOne((r) => r.url === URL);
        expect(paramsOf(unread)).toEqual({ page: "2", limit: "20", leida: "false" });
        unread.flush({});
        api.list({ leida: true, page: 1, limit: 10 }).subscribe();
        const read = http.expectOne((r) => r.url === URL);
        expect(paramsOf(read)).toEqual({ page: "1", limit: "10", leida: "true" });
        read.flush({});
    });

    it("unreadCount pide GET /notificaciones/unread-count sin parámetros", () => {
        const { api, http } = setup();
        api.unreadCount().subscribe();
        const request = http.expectOne(`${URL}/unread-count`);
        expect(request.request.method).toBe("GET");
        expect(request.request.params.keys()).toEqual([]);
        request.flush({ unreadCount: 2 });
    });

    it("markRead envía PATCH con cuerpo vacío al id codificado", () => {
        const { api, http } = setup();
        api.markRead("a b/1").subscribe();
        const request = http.expectOne(`${URL}/a%20b%2F1/leida`);
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual({});
        request.flush({});
    });

    it("markAllRead envía PATCH /notificaciones/leidas con cuerpo vacío", () => {
        const { api, http } = setup();
        api.markAllRead().subscribe();
        const request = http.expectOne(`${URL}/leidas`);
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual({});
        request.flush({ updated: 3 });
    });
});
