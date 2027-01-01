import { HttpClient, provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { dataChanges, dataChangesInterceptor } from "./data-changes";

function setup() {
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([dataChangesInterceptor])), provideHttpClientTesting()],
    });
    return { client: TestBed.inject(HttpClient), http: TestBed.inject(HttpTestingController) };
}

describe("dataChangesInterceptor", () => {
    it("marcar las novedades como vistas no recarga los datos (R4); gestionarlas sí cuenta", () => {
        const { client, http } = setup();
        const before = dataChanges();
        client.put("/api/v1/novedades/vista", {}).subscribe();
        http.expectOne("/api/v1/novedades/vista").flush(null);
        expect(dataChanges()).toBe(before);
        client.post("/api/v1/novedades/gestion", {}).subscribe();
        http.expectOne("/api/v1/novedades/gestion").flush({});
        expect(dataChanges()).toBe(before + 1);
    });
});
