import { writeAccessGuard } from "../accounts.guards";
import { InstallmentDetailPageComponent } from "./installment-detail-page.component";
import { InstallmentFormPageComponent } from "./installment-form-page.component";
import { unsavedInstallmentChangesGuard } from "./installments.guards";
import { InstallmentsPageComponent } from "./installments-page.component";
import routes from "./installments.routes";

describe("installments.routes", () => {
    it("declara lista, alta y detalle en ese orden, con `nueva` antes de `:id`", () => {
        expect(routes.map((route) => route.path)).toEqual(["", "nueva", ":id"]);
    });

    it("cada ruta lleva su componente y su título", () => {
        expect(routes[0]).toMatchObject({
            title: "Tarjetas y compras a plazos · Zephyrus",
            component: InstallmentsPageComponent,
            pathMatch: "full",
        });
        expect(routes[1]).toMatchObject({
            title: "Nueva compra a plazos · Zephyrus",
            component: InstallmentFormPageComponent,
        });
        expect(routes[2]).toMatchObject({
            title: "Compra a plazos · Zephyrus",
            component: InstallmentDetailPageComponent,
        });
        expect(new Set(routes.map((route) => route.title)).size).toBe(3);
    });

    it("el alta exige permiso de escritura y pregunta antes de salir con cambios", () => {
        expect(routes[1]?.canActivate).toEqual([writeAccessGuard]);
        expect(routes[1]?.canDeactivate).toEqual([unsavedInstallmentChangesGuard]);
        expect(routes[0]?.canActivate).toBeUndefined();
        expect(routes[2]?.canActivate).toBeUndefined();
    });
});
