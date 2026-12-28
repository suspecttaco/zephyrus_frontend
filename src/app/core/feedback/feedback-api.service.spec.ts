import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { firstValueFrom } from "rxjs";
import { FeedbackApi } from "./feedback-api.service";

function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(FeedbackApi), http: TestBed.inject(HttpTestingController) };
}

describe("FeedbackApi", () => {
    it("envía el cuerpo por POST /comentarios", () => {
        const { api, http } = setup();
        api.send({ type: "IDEA", message: "Una idea concreta" }).subscribe();
        const request = http.expectOne("/api/v1/comentarios");
        expect(request.request.method).toBe("POST");
        expect(request.request.body).toEqual({ type: "IDEA", message: "Una idea concreta" });
    });

    it("lista 20 por página con orden y solo los filtros activos (R16)", () => {
        const { api, http } = setup();
        api.list({ page: 2, order: "asc", tipo: "BUG" }).subscribe();
        const request = http.expectOne((candidate) => candidate.url === "/api/v1/comentarios");
        expect(request.request.params.toString()).toBe("page=2&limit=20&order=asc&tipo=BUG");
    });

    it("cuenta los nuevos con estado=NEW y limit=1 y devuelve el total (R15)", async () => {
        const { api, http } = setup();
        const total = firstValueFrom(api.countNew());
        const request = http.expectOne((candidate) => candidate.url === "/api/v1/comentarios");
        expect(request.request.params.toString()).toBe("estado=NEW&limit=1");
        request.flush({ data: [], page: 1, limit: 1, total: 7, totalPages: 7 });
        await expect(total).resolves.toBe(7);
    });

    it("cambia el estado por PATCH /comentarios/{id} (R19)", () => {
        const { api, http } = setup();
        api.setStatus("abc", "RESOLVED").subscribe();
        const request = http.expectOne("/api/v1/comentarios/abc");
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual({ status: "RESOLVED" });
    });
});
