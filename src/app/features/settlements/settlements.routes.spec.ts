import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, UrlTree, type ActivatedRouteSnapshot, type RouterStateSnapshot } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { SettlementDetailPageComponent } from "./settlement-detail-page.component";
import { SettlementFormPageComponent } from "./settlement-form-page.component";
import SETTLEMENTS_DEFAULT, { SETTLEMENTS_ROUTES } from "./settlements.routes";
import { settlementWriteGuard, unsavedSettlementGuard } from "./settlements.guards";
import { SettlementsPageComponent } from "./settlements-page.component";

describe("SETTLEMENTS_ROUTES", () => {
    it("los hijos van en orden: lista, nueva antes de :id y comodín", () => {
        expect(SETTLEMENTS_ROUTES.map((route) => route.path)).toEqual(["", "nueva", ":id", "**"]);
    });

    it("cada hijo lleva su título y su componente", () => {
        const [list, form, detail, wildcard] = SETTLEMENTS_ROUTES;
        expect(list.title).toBe("Liquidaciones · Zephyrus");
        expect(list.component).toBe(SettlementsPageComponent);
        expect(list.pathMatch).toBe("full");
        expect(form.title).toBe("Registrar pago · Zephyrus");
        expect(form.component).toBe(SettlementFormPageComponent);
        expect(detail.title).toBe("Liquidación · Zephyrus");
        expect(detail.component).toBe(SettlementDetailPageComponent);
        expect(wildcard.redirectTo).toBe("");
    });

    it("solo el formulario lleva guarda de rol y de cambios sin guardar", () => {
        const [list, form, detail] = SETTLEMENTS_ROUTES;
        expect(form.canActivate).toEqual([settlementWriteGuard]);
        expect(form.canDeactivate).toEqual([unsavedSettlementGuard]);
        for (const route of [list, detail]) {
            expect(route.canActivate).toBeUndefined();
            expect(route.canDeactivate).toBeUndefined();
        }
    });

    it("la exportación por omisión es la misma lista", () => {
        expect(SETTLEMENTS_DEFAULT).toBe(SETTLEMENTS_ROUTES);
    });
});

describe("settlementWriteGuard", () => {
    function run(role: GlobalRole) {
        TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { role: signal(role) } }] });
        const result = TestBed.runInInjectionContext(() =>
            settlementWriteGuard({} as unknown as ActivatedRouteSnapshot, {} as unknown as RouterStateSnapshot),
        );
        return { result, router: TestBed.inject(Router), toasts: TestBed.inject(ToastService) };
    }

    afterEach(() => {
        TestBed.resetTestingModule();
    });

    it("un lector global vuelve a /liquidaciones con el aviso de solo lectura", () => {
        const { result, router, toasts } = run("READER");
        expect(result).toBeInstanceOf(UrlTree);
        expect(router.serializeUrl(result as UrlTree)).toBe("/liquidaciones");
        expect(toasts.toasts().map((toast) => toast.message)).toEqual([
            "Tu rol en este hogar es de solo lectura: no puedes registrar pagos.",
        ]);
    });

    it.each<GlobalRole>(["MEMBER", "HOUSEHOLD_ADMIN"])("%s pasa sin aviso", (role) => {
        const { result, toasts } = run(role);
        expect(result).toBe(true);
        expect(toasts.toasts()).toHaveLength(0);
    });
});
