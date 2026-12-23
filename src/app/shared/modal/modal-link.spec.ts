import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, RouterLink, type ActivatedRouteSnapshot, type UrlTree } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { matrixParams, modalLink, redirectToModal } from "./modal-link";

@Component({
    imports: [RouterLink],
    template: `
        <a id="new" [routerLink]="newLink" [relativeTo]="null" queryParamsHandling="preserve">Nueva</a>
        <a id="cash" [routerLink]="cashLink" [relativeTo]="null" queryParamsHandling="preserve">Efectivo</a>
        <a id="edit" [routerLink]="editLink" [relativeTo]="null" queryParamsHandling="preserve">Editar</a>
    `,
})
class LinksComponent {
    readonly newLink = modalLink("cuenta", "nueva");
    readonly cashLink = modalLink("cuenta", "nueva", { tipo: "CASH" });
    readonly editLink = modalLink("cuenta", "abc", "editar");
}

describe("modalLink", () => {
    async function render(url: string) {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([
                    { path: "cuentas", children: [{ path: ":id", component: LinksComponent }] },
                    { path: "", pathMatch: "full", component: LinksComponent },
                ]),
            ],
        });
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl(url);
        harness.fixture.detectChanges();
        const root = harness.fixture.nativeElement as HTMLElement;
        const href = (id: string) => root.querySelector(`#${id}`)?.getAttribute("href");
        return { href };
    }

    it("desde una ruta anidada conserva la ruta primaria y solo añade la auxiliar", async () => {
        const { href } = await render("/cuentas/x1");
        expect(href("new")).toBe("/cuentas/x1(modal:cuenta/nueva)");
        expect(href("edit")).toBe("/cuentas/x1(modal:cuenta/abc/editar)");
    });

    it("conserva la query del origen y admite parámetros de matriz para precargar el tipo", async () => {
        const { href } = await render("/cuentas/x1?vista=plazos");
        expect(href("cash")).toBe("/cuentas/x1(modal:cuenta/nueva;tipo=CASH)?vista=plazos");
    });

    it("sobre Inicio la ruta primaria queda vacía", async () => {
        const { href } = await render("/");
        expect(href("new")).toBe("/(modal:cuenta/nueva)");
    });
});

describe("redirectToModal", () => {
    it("devuelve el árbol con el fondo por defecto, el modal y la query de entrada", () => {
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        const guard = redirectToModal((route) => ({
            primary: `/cuentas/${route.paramMap.get("id") ?? ""}`,
            modal: `cuenta/${route.paramMap.get("id") ?? ""}/editar`,
        }));
        const route = {
            paramMap: { get: () => "abc" },
            queryParams: { vista: "ciclo" },
        } as unknown as ActivatedRouteSnapshot;
        const tree = TestBed.runInInjectionContext(() => guard(route, undefined as never)) as UrlTree;
        expect(TestBed.inject(Router).serializeUrl(tree)).toBe("/cuentas/abc(modal:cuenta/abc/editar)?vista=ciclo");
    });

    it("quita de la query los parámetros que solo servían para elegir el fondo", () => {
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        const guard = redirectToModal(() => ({ primary: "/", modal: "tarjeta/abc/pagar" }), ["origen"]);
        const route = {
            paramMap: { get: () => "abc" },
            queryParams: { origen: "inicio", vista: "pagos" },
        } as unknown as ActivatedRouteSnapshot;
        const tree = TestBed.runInInjectionContext(() => guard(route, undefined as never)) as UrlTree;
        expect(TestBed.inject(Router).serializeUrl(tree)).toBe("/(modal:tarjeta/abc/pagar)?vista=pagos");
    });

    it("`addQuery` suma a la query del fondo lo que el enlace anterior traía en otro formato", () => {
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        const guard = redirectToModal(
            () => ({ primary: "/movimientos", modal: "movimiento/nuevo" }),
            ["origen", "volver"],
            () => ({ tipo: "EGRESO" }),
        );
        const route = {
            paramMap: { get: () => null },
            queryParams: { origen: "movimientos", volver: "tipo=EGRESO", vista: "plazos" },
        } as unknown as ActivatedRouteSnapshot;
        const tree = TestBed.runInInjectionContext(() => guard(route, undefined as never)) as UrlTree;
        expect(TestBed.inject(Router).serializeUrl(tree)).toBe(
            "/movimientos(modal:movimiento/nuevo)?vista=plazos&tipo=EGRESO",
        );
    });
});

describe("matrixParams", () => {
    it("arma «;clave=valor» en el orden dado, escapa y omite lo nulo o indefinido", () => {
        expect(matrixParams({ de: "a", a: "b c", monto: null, modo: undefined, x: "1;2" })).toBe(
            ";de=a;a=b%20c;x=1%3B2",
        );
        expect(matrixParams({})).toBe("");
    });
});
