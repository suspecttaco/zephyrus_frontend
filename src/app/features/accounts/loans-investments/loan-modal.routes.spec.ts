import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { LoanFormDialogComponent } from "./loan-form-dialog.component";
import routes from "./loan-modal.routes";

describe("modal «Registrar préstamo»", () => {
    it("R3: es `prestamo/nuevo`, de ancho xl, con aviso de descarte y sin guarda de escritura", async () => {
        const [route] = routes;
        expect(route.path).toBe("nuevo");
        expect(route.canDeactivate).toEqual([modalLeaveGuard]);
        expect(route.canActivate).toBeUndefined();
        const data = route.data?.["modal"] as ModalRouteData;
        expect(data.size).toBe("xl");
        expect(data.discard?.discardTitle).toBe("¿Descartar el préstamo?");
        await expect(data.load()).resolves.toBe(LoanFormDialogComponent);
    });
});
