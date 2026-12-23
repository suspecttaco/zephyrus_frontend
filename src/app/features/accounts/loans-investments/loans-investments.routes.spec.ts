import { TestBed } from "@angular/core/testing";
import {
    Router,
    type UrlTree,
    type ActivatedRouteSnapshot,
    type CanActivateFn,
    type RouterStateSnapshot,
} from "@angular/router";
import { InvestmentDetailPageComponent } from "./investment-detail-page.component";
import INVESTMENTS_DEFAULT, { INVESTMENTS_ROUTES } from "./investments.routes";
import { InvestmentsListPageComponent } from "./investments-list-page.component";
import { LoanDetailPageComponent } from "./loan-detail-page.component";
import LOANS_DEFAULT, { LOANS_ROUTES } from "./loans.routes";
import { LoansListPageComponent } from "./loans-list-page.component";

describe("LOANS_ROUTES e INVESTMENTS_ROUTES", () => {
    it("los hijos van en orden: lista, alta antes de :id y comodín", () => {
        expect(LOANS_ROUTES.map((route) => route.path)).toEqual(["", "nuevo", ":id", "**"]);
        expect(INVESTMENTS_ROUTES.map((route) => route.path)).toEqual(["", "nueva", ":id", "**"]);
    });

    it("cada hijo lleva su título y su componente", () => {
        const [list, form, detail, wildcard] = LOANS_ROUTES;
        expect(list.title).toBe("Préstamos · Zephyrus");
        expect(list.component).toBe(LoansListPageComponent);
        expect(list.pathMatch).toBe("full");
        expect(form.component).toBeUndefined();
        expect(form.children).toEqual([]);
        expect(detail.title).toBe("Préstamo · Zephyrus");
        expect(detail.component).toBe(LoanDetailPageComponent);
        expect(wildcard.redirectTo).toBe("");
        const [ilist, iform, idetail, iwildcard] = INVESTMENTS_ROUTES;
        expect(ilist.title).toBe("Inversiones · Zephyrus");
        expect(ilist.component).toBe(InvestmentsListPageComponent);
        expect(iform.component).toBeUndefined();
        expect(iform.children).toEqual([]);
        expect(idetail.title).toBe("Inversión · Zephyrus");
        expect(idetail.component).toBe(InvestmentDetailPageComponent);
        expect(iwildcard.redirectTo).toBe("");
    });

    it("las rutas antiguas de alta solo redirigen y cada pantalla tiene su propio estado", () => {
        for (const route of [LOANS_ROUTES[1], INVESTMENTS_ROUTES[1]]) {
            expect(route.canActivate).toHaveLength(1);
            expect(route.canDeactivate).toBeUndefined();
        }
        for (const route of [LOANS_ROUTES[0], LOANS_ROUTES[2], INVESTMENTS_ROUTES[0], INVESTMENTS_ROUTES[2]]) {
            expect(route.canActivate).toBeUndefined();
            expect(route.providers?.length).toBe(1);
        }
    });

    it("la exportación por omisión es la misma lista", () => {
        expect(LOANS_DEFAULT).toBe(LOANS_ROUTES);
        expect(INVESTMENTS_DEFAULT).toBe(INVESTMENTS_ROUTES);
    });
});

describe("enlace anterior al alta", () => {
    afterEach(() => {
        TestBed.resetTestingModule();
    });

    it.each([
        [LOANS_ROUTES, "/prestamos(modal:prestamo/nuevo)?hogar=abc"],
        [INVESTMENTS_ROUTES, "/inversiones(modal:inversion/nueva)?hogar=abc"],
    ])("redirige al modal sobre la lista y conserva la query", (routes, expected) => {
        TestBed.configureTestingModule({});
        const guard = routes[1].canActivate?.[0] as CanActivateFn;
        const tree = TestBed.runInInjectionContext(() =>
            guard(
                { queryParams: { hogar: "abc" } } as unknown as ActivatedRouteSnapshot,
                {} as unknown as RouterStateSnapshot,
            ),
        ) as UrlTree;
        expect(TestBed.inject(Router).serializeUrl(tree)).toBe(expected);
    });
});
