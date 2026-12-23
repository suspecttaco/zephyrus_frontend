import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, UrlTree, type ActivatedRouteSnapshot, type RouterStateSnapshot } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { DebtDetailPageComponent } from "./debt-detail-page.component";
import { HouseholdDebtFormDialogComponent } from "./household-debt-form-dialog.component";
import DEBTS_DEFAULT, { DEBTS_ROUTES } from "./debts.routes";
import { debtWriteGuard } from "./debts.guards";
import { DebtsPageComponent } from "./debts-page.component";

describe("DEBTS_ROUTES", () => {
    it("los hijos van en orden: lista, nueva antes de :id y comodín", () => {
        expect(DEBTS_ROUTES.map((route) => route.path)).toEqual(["", "nueva", ":id", "**"]);
    });

    it("la lista y el detalle llevan título y componente; `nueva` solo redirige al modal", () => {
        const [list, form, detail, wildcard] = DEBTS_ROUTES;
        expect(list.title).toBe("Deudas del hogar · Zephyrus");
        expect(list.component).toBe(DebtsPageComponent);
        expect(list.pathMatch).toBe("full");
        expect(form.component).toBeUndefined();
        expect(form.title).toBeUndefined();
        expect(form.children).toEqual([]);
        expect(form.canActivate).toHaveLength(1);
        expect(form.canDeactivate).toBeUndefined();
        expect(detail.title).toBe("Deuda · Zephyrus");
        expect(detail.component).toBe(DebtDetailPageComponent);
        expect(wildcard.redirectTo).toBe("");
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

describe("debt-modal.routes", () => {
    it("`nueva` lleva la guarda de escritura, la de descarte y el diálogo diferido de 36 rem", async () => {
        const { default: modal } = await import("./debt-modal.routes");
        expect(modal.map((route) => route.path)).toEqual(["nueva"]);
        const [form] = modal;
        expect(form.canActivate).toEqual([debtWriteGuard]);
        expect(form.canDeactivate).toEqual([modalLeaveGuard]);
        const config = (form.data as { modal: ModalRouteData }).modal;
        expect(config.size).toBe("xl");
        expect(config.discard?.discardTitle).toBe("¿Salir sin registrar la deuda?");
        expect(await config.load()).toBe(HouseholdDebtFormDialogComponent);
    });
});
