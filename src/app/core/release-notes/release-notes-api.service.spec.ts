import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { ReleaseNotesApi } from "./release-notes-api.service";

function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(ReleaseNotesApi), http: TestBed.inject(HttpTestingController) };
}

describe("ReleaseNotesApi", () => {
    it("historial, pendientes y marca (R1, R4, R8)", () => {
        const { api, http } = setup();
        api.list(2).subscribe();
        api.pending().subscribe();
        api.markSeen("2026-12-25T18:00:00.123Z").subscribe();
        expect(http.expectOne("/api/v1/novedades?page=2&limit=20").request.method).toBe("GET");
        expect(http.expectOne("/api/v1/novedades/pendientes").request.method).toBe("GET");
        const seen = http.expectOne("/api/v1/novedades/vista");
        expect(seen.request.method).toBe("PUT");
        expect(seen.request.body).toEqual({ through: "2026-12-25T18:00:00.123Z" });
        http.verify();
    });

    it("gestión: lista con y sin estado, alta, cambio y borrado", () => {
        const { api, http } = setup();
        api.listManaged({ page: 1, order: "asc" }).subscribe();
        api.listManaged({ page: 3, order: "desc", estado: "DRAFT" }).subscribe();
        api.create({ date: "2026-12-25", text: "Nuevo" }).subscribe();
        api.update("n1", { status: "PUBLISHED" }).subscribe();
        api.remove("n1").subscribe();
        http.expectOne("/api/v1/novedades/gestion?page=1&limit=20&order=asc");
        http.expectOne("/api/v1/novedades/gestion?page=3&limit=20&order=desc&estado=DRAFT");
        const create = http.expectOne((r) => r.method === "POST");
        expect(create.request.url).toBe("/api/v1/novedades/gestion");
        expect(create.request.body).toEqual({ date: "2026-12-25", text: "Nuevo" });
        const update = http.expectOne((r) => r.method === "PATCH");
        expect(update.request.url).toBe("/api/v1/novedades/gestion/n1");
        expect(update.request.body).toEqual({ status: "PUBLISHED" });
        expect(http.expectOne((r) => r.method === "DELETE").request.url).toBe("/api/v1/novedades/gestion/n1");
        http.verify();
    });
});
