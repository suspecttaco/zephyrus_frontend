import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import type { Observable } from "rxjs";
import { InvitationsApi } from "./invitations-api.service";

function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(InvitationsApi), http: TestBed.inject(HttpTestingController) };
}

describe("InvitationsApi", () => {
    it("lista, crea y revoca en las rutas del hogar", () => {
        const { api, http } = setup();
        api.list("g").subscribe();
        expect(http.expectOne("/api/v1/grupohogares/g/invitaciones").request.method).toBe("GET");
        api.create("g", "READER").subscribe();
        const create = http.expectOne("/api/v1/grupohogares/g/invitaciones");
        expect(create.request.method).toBe("POST");
        expect(create.request.body).toEqual({ role: "READER" });
        api.revoke("g", "i").subscribe();
        expect(http.expectOne("/api/v1/grupohogares/g/invitaciones/i").request.method).toBe("DELETE");
    });

    it("consultar y aceptar llevan el código en el cuerpo y nunca en la URL", () => {
        const { api, http } = setup();
        for (const [send, url] of [
            [() => api.preview("ABCD"), "/api/v1/invitaciones/consultar"],
            [() => api.accept("ABCD"), "/api/v1/invitaciones/aceptar"],
        ] as [() => Observable<unknown>, string][]) {
            send().subscribe();
            const { request } = http.expectOne(url);
            expect(request.urlWithParams).toBe(url);
            expect(request.method).toBe("POST");
            expect(request.body).toEqual({ code: "ABCD" });
        }
    });
});
