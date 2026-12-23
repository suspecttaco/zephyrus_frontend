import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { BudgetFormDialogComponent } from "./budget-form-dialog.component";
import routes from "./budget-modal.routes";

describe("modal «Registrar presupuesto»", () => {
    it("R3: es `presupuesto/nuevo`, de ancho xl, con aviso de descarte y sin guarda de permisos", async () => {
        const [route] = routes;
        expect(route.path).toBe("nuevo");
        expect(route.canDeactivate).toEqual([modalLeaveGuard]);
        expect(route.canActivate).toBeUndefined();
        const data = route.data?.["modal"] as ModalRouteData;
        expect(data.size).toBe("xl");
        expect(data.discard?.discardTitle).toBe("¿Salir sin guardar?");
        await expect(data.load()).resolves.toBe(BudgetFormDialogComponent);
    });
});
