import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, UrlTree, type ActivatedRouteSnapshot, type RouterStateSnapshot } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { InvestmentDetailPageComponent } from "./investment-detail-page.component";
import { InvestmentFormPageComponent } from "./investment-form-page.component";
import INVESTMENTS_DEFAULT, { INVESTMENTS_ROUTES } from "./investments.routes";
import { InvestmentsListPageComponent } from "./investments-list-page.component";
import { LoanDetailPageComponent } from "./loan-detail-page.component";
import LOANS_DEFAULT, { LOANS_ROUTES } from "./loans.routes";
import { LoansListPageComponent } from "./loans-list-page.component";
import { investmentCreateGuard, unsavedInvestmentGuard } from "./loans-investments.guards";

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
        expect(iform.title).toBe("Registrar inversión · Zephyrus");
        expect(iform.component).toBe(InvestmentFormPageComponent);
        expect(idetail.title).toBe("Inversión · Zephyrus");
        expect(idetail.component).toBe(InvestmentDetailPageComponent);
        expect(iwildcard.redirectTo).toBe("");
    });

    it("solo los formularios llevan guardas y cada pantalla su propio estado", () => {
        expect(LOANS_ROUTES[1].canActivate).toHaveLength(1);
        expect(LOANS_ROUTES[1].canDeactivate).toBeUndefined();
        expect(INVESTMENTS_ROUTES[1].canActivate).toEqual([investmentCreateGuard]);
        expect(INVESTMENTS_ROUTES[1].canDeactivate).toEqual([unsavedInvestmentGuard]);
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
    it("/prestamos/nuevo redirige al modal sobre la lista y conserva la query", () => {
        TestBed.configureTestingModule({});
        const guard = LOANS_ROUTES[1].canActivate?.[0] as typeof investmentCreateGuard;
        const tree = TestBed.runInInjectionContext(() =>
            guard(
                { queryParams: { hogar: "abc" } } as unknown as ActivatedRouteSnapshot,
                {} as unknown as RouterStateSnapshot,
            ),
        ) as UrlTree;
        expect(TestBed.inject(Router).serializeUrl(tree)).toBe("/prestamos(modal:prestamo/nuevo)?hogar=abc");
        TestBed.resetTestingModule();
    });
});

describe("guardas de alta", () => {
    function run(guard: typeof investmentCreateGuard, role: GlobalRole) {
        TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { role: signal(role) } }] });
        const result = TestBed.runInInjectionContext(() =>
            guard({} as unknown as ActivatedRouteSnapshot, {} as unknown as RouterStateSnapshot),
        );
        return { result, router: TestBed.inject(Router), toasts: TestBed.inject(ToastService) };
    }

    afterEach(() => {
        TestBed.resetTestingModule();
    });

    it.each(["MEMBER", "HOUSEHOLD_ADMIN"] as const)("deja pasar a %s", (role) => {
        expect(run(investmentCreateGuard, role).result).toBe(true);
    });

    it("redirige al lector a la lista con un aviso", () => {
        const investment = run(investmentCreateGuard, "READER");
        expect(investment.result).toBeInstanceOf(UrlTree);
        expect(investment.toasts.toasts().map((toast) => toast.variant)).toEqual(["warning"]);
        expect(investment.router.serializeUrl(investment.result as UrlTree)).toBe("/inversiones");
    });
});
