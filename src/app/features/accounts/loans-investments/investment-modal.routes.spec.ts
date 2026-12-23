import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { InvestmentFormDialogComponent } from "./investment-form-dialog.component";
import routes from "./investment-modal.routes";

describe("modal «Registrar inversión»", () => {
    it("R3: es `inversion/nueva`, de ancho xl, con aviso de descarte y sin guarda de permisos", async () => {
        const [route] = routes;
        expect(route.path).toBe("nueva");
        expect(route.canDeactivate).toEqual([modalLeaveGuard]);
        expect(route.canActivate).toBeUndefined();
        const data = route.data?.["modal"] as ModalRouteData;
        expect(data.size).toBe("xl");
        expect(data.discard?.discardTitle).toBe("¿Descartar la inversión?");
        await expect(data.load()).resolves.toBe(InvestmentFormDialogComponent);
    });
});
