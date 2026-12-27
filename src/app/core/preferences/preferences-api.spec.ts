import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { PreferencesApi } from "./preferences-api";

const USER = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11";

function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(PreferencesApi), http: TestBed.inject(HttpTestingController) };
}

describe("PreferencesApi", () => {
    it("GET /usuarios/{id}/preferencias", () => {
        const { api, http } = setup();
        api.get(USER).subscribe();
        const request = http.expectOne(`/api/v1/usuarios/${USER}/preferencias`);
        expect(request.request.method).toBe("GET");
        request.flush({});
        http.verify();
    });

    it("PATCH con el cuerpo exacto como JSON y null para reiniciar", () => {
        const { api, http } = setup();
        api.update(USER, { currency: "USD" }).subscribe();
        const first = http.expectOne(`/api/v1/usuarios/${USER}/preferencias`);
        expect(first.request.method).toBe("PATCH");
        expect(first.request.body).toEqual({ currency: "USD" });
        expect(first.request.serializeBody()).toBe('{"currency":"USD"}');
        expect(first.request.detectContentTypeHeader()).toBe("application/json");
        first.flush({});
        api.update(USER, { currency: null, locale: null, theme: null }).subscribe();
        const reset = http.expectOne(`/api/v1/usuarios/${USER}/preferencias`);
        expect(reset.request.body).toEqual({ currency: null, locale: null, theme: null });
        reset.flush({});
        http.verify();
    });

    it("PATCH de la paleta: en mayúsculas, null para reiniciar y sin la llave si no cambia (F61 R13)", () => {
        const { api, http } = setup();
        api.update(USER, { palette: "marino" }).subscribe();
        const change = http.expectOne(`/api/v1/usuarios/${USER}/preferencias`);
        expect(change.request.serializeBody()).toBe('{"palette":"MARINO"}');
        change.flush({});
        api.update(USER, { palette: null }).subscribe();
        const reset = http.expectOne(`/api/v1/usuarios/${USER}/preferencias`);
        expect(reset.request.serializeBody()).toBe('{"palette":null}');
        reset.flush({});
        api.update(USER, { currency: "USD" }).subscribe();
        const other = http.expectOne(`/api/v1/usuarios/${USER}/preferencias`);
        expect(other.request.serializeBody()).toBe('{"currency":"USD"}');
        other.flush({});
        http.verify();
    });

    it("PATCH de la zona: solo la llave que cambia, y null para reiniciar", () => {
        const { api, http } = setup();
        api.update(USER, { timeZone: "America/Mazatlan" }).subscribe();
        const change = http.expectOne(`/api/v1/usuarios/${USER}/preferencias`);
        expect(change.request.serializeBody()).toBe('{"timeZone":"America/Mazatlan"}');
        change.flush({});
        api.update(USER, { timeZone: null }).subscribe();
        const reset = http.expectOne(`/api/v1/usuarios/${USER}/preferencias`);
        expect(reset.request.serializeBody()).toBe('{"timeZone":null}');
        reset.flush({});
        http.verify();
    });

    it("GET /zonas-horarias sin parámetros", () => {
        const { api, http } = setup();
        api.timeZones().subscribe();
        const request = http.expectOne("/api/v1/zonas-horarias");
        expect(request.request.method).toBe("GET");
        request.flush({ data: [] });
        http.verify();
    });

    it("el id viaja codificado en la ruta", () => {
        const { api, http } = setup();
        api.get("a/b").subscribe();
        http.expectOne("/api/v1/usuarios/a%2Fb/preferencias").flush({});
    });

    it("catálogos: GET /monedas y GET /locales sin parámetros", () => {
        const { api, http } = setup();
        api.currencies().subscribe();
        api.locales().subscribe();
        expect(http.expectOne("/api/v1/monedas").request.method).toBe("GET");
        expect(http.expectOne("/api/v1/locales").request.method).toBe("GET");
        http.verify();
    });
});
