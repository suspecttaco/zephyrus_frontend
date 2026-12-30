import { writeAccessGuard } from "../accounts.guards";
import { installmentModalRoutes } from "./installment-modal.routes";

describe("installmentModalRoutes", () => {
    it("la edición es un modal auxiliar cerrado a quien no escribe, con su descarte propio", () => {
        const edit = installmentModalRoutes.find((route) => route.path === "compras/:id/editar");
        expect(edit?.outlet).toBe("modal");
        expect(edit?.canActivate).toEqual([writeAccessGuard]);
        expect(edit?.canDeactivate).toHaveLength(1);
        expect(edit?.data?.["modal"]).toMatchObject({
            size: "2xl",
            discard: { discardTitle: "¿Descartar los cambios?" },
        });
    });

    it("el alta conserva su descarte", () => {
        const create = installmentModalRoutes.find((route) => route.path === "compras/nueva");
        expect(create?.data?.["modal"]).toMatchObject({
            discard: { discardTitle: "¿Descartar la compra a plazos?" },
        });
    });
});
