import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { legacyContactsRedirect } from "./legacy-redirect";

@Component({ template: "" })
class BlankComponent {}

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "personas", redirectTo: legacyContactsRedirect },
                {
                    path: "contactos",
                    children: [
                        { path: "", component: BlankComponent },
                        { path: "deudas", component: BlankComponent },
                        { path: ":id", component: BlankComponent },
                        { path: ":id/editar", component: BlankComponent },
                    ],
                },
                { path: "cuenta/nueva", outlet: "modal", component: BlankComponent },
            ]),
        ],
    });
    return TestBed.inject(Router);
}

afterEach(() => {
    TestBed.resetTestingModule();
});

describe("legacyContactsRedirect", () => {
    it.each([
        ["/personas", "/contactos"],
        ["/personas/deudas", "/contactos/deudas"],
        [
            "/personas/a1000000-0000-4000-8000-000000000001/editar",
            "/contactos/a1000000-0000-4000-8000-000000000001/editar",
        ],
    ])("%s lleva a %s", async (from, to) => {
        const router = setup();
        await router.navigateByUrl(from);
        expect(router.url).toBe(to);
    });

    it("conserva la consulta y el fragmento", async () => {
        const router = setup();
        await router.navigateByUrl("/personas/deudas?estado=todas&pagina=2#lista");
        expect(router.url).toBe("/contactos/deudas?estado=todas&pagina=2#lista");
    });

    it("conserva la salida auxiliar del modal", async () => {
        const router = setup();
        await router.navigateByUrl("/personas/deudas?estado=todas#lista(modal:cuenta/nueva)");
        expect(router.url).toBe("/contactos/deudas?estado=todas#lista(modal:cuenta/nueva)");
    });

    it("una URL nueva no se toca", async () => {
        const router = setup();
        await router.navigateByUrl("/contactos/deudas?estado=todas");
        expect(router.url).toBe("/contactos/deudas?estado=todas");
    });
});
