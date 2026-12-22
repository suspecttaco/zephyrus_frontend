import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, type CanActivateFn, type UrlTree } from "@angular/router";
import { writeAccessGuard } from "../accounts.guards";
import { InstallmentDetailPageComponent } from "./installment-detail-page.component";
import routes from "./installments.routes";

function run(guard: CanActivateFn, url: string): UrlTree {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const router = TestBed.inject(Router);
    const tree = router.parseUrl(url);
    const snapshot = { queryParamMap: { get: (name: string) => tree.queryParamMap.get(name) } };
    return TestBed.runInInjectionContext(() => guard(snapshot as never, { url } as never)) as UrlTree;
}

describe("installments.routes", () => {
    it("declara la redirección de la lista, el enlace anterior de alta y el detalle, con `nueva` antes de `:id`", () => {
        expect(routes.map((route) => route.path)).toEqual(["", "nueva", ":id"]);
    });

    it("la lista ya no es una página: redirige y el detalle conserva su componente y su título", () => {
        expect(routes[0]).toMatchObject({ pathMatch: "full" });
        expect(routes[0]?.component).toBeUndefined();
        expect(routes[0]?.canActivate).toHaveLength(1);
        expect(routes[2]).toMatchObject({
            title: "Compra a plazos · Zephyrus",
            component: InstallmentDetailPageComponent,
        });
    });

    it("`/tarjetas` lleva a la pestaña de plazos y traduce estado y página; `cuenta` se descarta", () => {
        const guard = routes[0]?.canActivate?.[0] as CanActivateFn;
        expect(run(guard, "/tarjetas").toString()).toBe("/movimientos?vista=plazos");
        const tree = run(guard, "/tarjetas?cuenta=abc&estado=terminadas&pagina=3");
        expect(tree.queryParams).toEqual({ vista: "plazos", estado: "terminadas", "pagina-plazos": "3" });
        expect(tree.queryParams["cuenta"]).toBeUndefined();
    });

    it("`/tarjetas(modal:…)` conserva la salida auxiliar para que el modal se abra", () => {
        const guard = routes[0]?.canActivate?.[0] as CanActivateFn;
        const tree = run(guard, "/tarjetas(modal:tarjeta/abc/nueva-compra)?cuenta=abc");
        expect(tree.toString()).toBe("/movimientos(modal:tarjeta/abc/nueva-compra)?vista=plazos");
    });

    it("`nueva` exige escritura y abre el modal sobre la pestaña de plazos, con la tarjeta si la trae", () => {
        expect(routes[1]?.component).toBeUndefined();
        expect(routes[1]?.canActivate).toHaveLength(2);
        expect(routes[1]?.canActivate?.[0]).toBe(writeAccessGuard);
        const guard = routes[1]?.canActivate?.[1] as CanActivateFn;
        const general = run(guard, "/tarjetas/nueva");
        expect(general.queryParams).toEqual({ vista: "plazos" });
        expect(general.root.children["modal"].segments.map((segment) => segment.path)).toEqual(["compras", "nueva"]);
        const card = run(guard, "/tarjetas/nueva?cuenta=abc");
        expect(card.root.children["modal"].segments.map((segment) => segment.path)).toEqual([
            "tarjeta",
            "abc",
            "nueva-compra",
        ]);
    });
});
