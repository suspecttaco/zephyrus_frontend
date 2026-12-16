import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, UrlTree, type ActivatedRouteSnapshot, type RouterStateSnapshot } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { DebtDetailPageComponent } from "./debt-detail-page.component";
import { DebtFormPageComponent } from "./debt-form-page.component";
import DEBTS_DEFAULT, { DEBTS_ROUTES } from "./debts.routes";
import { debtWriteGuard, unsavedDebtGuard } from "./debts.guards";
import { DebtsPageComponent } from "./debts-page.component";

describe("DEBTS_ROUTES", () => {
    it("los hijos van en orden: lista, nueva antes de :id y comodín", () => {
        expect(DEBTS_ROUTES.map((route) => route.path)).toEqual(["", "nueva", ":id", "**"]);
    });

    it("cada hijo lleva su título y su componente", () => {
        const [list, form, detail, wildcard] = DEBTS_ROUTES;
        expect(list.title).toBe("Deudas del hogar · Zephyrus");
        expect(list.component).toBe(DebtsPageComponent);
        expect(list.pathMatch).toBe("full");
        expect(form.title).toBe("Registrar deuda · Zephyrus");
        expect(form.component).toBe(DebtFormPageComponent);
        expect(detail.title).toBe("Deuda · Zephyrus");
        expect(detail.component).toBe(DebtDetailPageComponent);
        expect(wildcard.redirectTo).toBe("");
    });

    it("solo el formulario lleva guarda de rol y de cambios sin guardar", () => {
        const [list, form, detail] = DEBTS_ROUTES;
        expect(form.canActivate).toEqual([debtWriteGuard]);
        expect(form.canDeactivate).toEqual([unsavedDebtGuard]);
        for (const route of [list, detail]) {
            expect(route.canActivate).toBeUndefined();
            expect(route.canDeactivate).toBeUndefined();
        }
    });

    it("la exportación por omisión es la misma lista", () => {
        expect(DEBTS_DEFAULT).toBe(DEBTS_ROUTES);
    });
});

describe("debtWriteGuard", () => {
    function run(role: GlobalRole) {
        TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { role: signal(role) } }] });
        const result = TestBed.runInInjectionContext(() =>
            debtWriteGuard({} as unknown as ActivatedRouteSnapshot, {} as unknown as RouterStateSnapshot),
        );
        return { result, router: TestBed.inject(Router), toasts: TestBed.inject(ToastService) };
    }

    afterEach(() => {
        TestBed.resetTestingModule();
    });

    it("un lector global vuelve a /deudas con el aviso de solo lectura", () => {
        const { result, router, toasts } = run("READER");
        expect(result).toBeInstanceOf(UrlTree);
        expect(router.serializeUrl(result as UrlTree)).toBe("/deudas");
        expect(toasts.toasts().map((toast) => toast.message)).toEqual([
            "Tu rol en este hogar es de solo lectura: no puedes registrar deudas.",
        ]);
    });

    it.each<GlobalRole>(["MEMBER", "HOUSEHOLD_ADMIN"])("%s pasa sin aviso", (role) => {
        const { result, toasts } = run(role);
        expect(result).toBe(true);
        expect(toasts.toasts()).toHaveLength(0);
    });
});
