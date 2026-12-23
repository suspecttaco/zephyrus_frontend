import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, UrlTree, type ActivatedRouteSnapshot, type RouterStateSnapshot } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { SettlementFormDialogComponent } from "./settlement-form-dialog.component";
import { SettlementDetailPageComponent } from "./settlement-detail-page.component";
import SETTLEMENTS_DEFAULT, { SETTLEMENTS_ROUTES } from "./settlements.routes";
import { settlementWriteGuard } from "./settlements.guards";
import { SettlementsPageComponent } from "./settlements-page.component";

describe("SETTLEMENTS_ROUTES", () => {
    it("los hijos van en orden: lista, nueva antes de :id y comodín", () => {
        expect(SETTLEMENTS_ROUTES.map((route) => route.path)).toEqual(["", "nueva", ":id", "**"]);
    });

    it("la lista y el detalle llevan título y componente; `nueva` solo redirige al modal", () => {
        const [list, form, detail, wildcard] = SETTLEMENTS_ROUTES;
        expect(list.title).toBe("Liquidaciones · Zephyrus");
        expect(list.component).toBe(SettlementsPageComponent);
        expect(list.pathMatch).toBe("full");
        expect(form.component).toBeUndefined();
        expect(form.title).toBeUndefined();
        expect(form.children).toEqual([]);
        expect(form.canActivate).toHaveLength(1);
        expect(form.canDeactivate).toBeUndefined();
        expect(detail.title).toBe("Liquidación · Zephyrus");
        expect(detail.component).toBe(SettlementDetailPageComponent);
        expect(wildcard.redirectTo).toBe("");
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

describe("settlement-modal.routes", () => {
    it("`nueva` lleva la guarda de escritura, la de descarte y el diálogo diferido de 36 rem", async () => {
        const { default: modal } = await import("./settlement-modal.routes");
        expect(modal.map((route) => route.path)).toEqual(["nueva"]);
        const [form] = modal;
        expect(form.canActivate).toEqual([settlementWriteGuard]);
        expect(form.canDeactivate).toEqual([modalLeaveGuard]);
        const config = (form.data as { modal: ModalRouteData }).modal;
        expect(config.size).toBe("xl");
        expect(config.discard?.discardTitle).toBe("¿Salir sin registrar el pago?");
        expect(await config.load()).toBe(SettlementFormDialogComponent);
    });
});
