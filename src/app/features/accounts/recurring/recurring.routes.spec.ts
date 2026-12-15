import { ConfirmFormPageComponent } from "./confirm-form-page.component";
import { RecurringDetailPageComponent } from "./recurring-detail-page.component";
import { RecurringFormPageComponent } from "./recurring-form-page.component";
import { recurringWriteGuard, unsavedRecurringChangesGuard } from "./recurring.guards";
import { RecurringListPageComponent } from "./recurring-list-page.component";
import routes from "./recurring.routes";

describe("recurring.routes", () => {
    it("declara las cinco rutas en orden, con `nuevo` antes de `:id`", () => {
        expect(routes.map((route) => route.path)).toEqual(["", "nuevo", ":id", ":id/editar", ":id/confirmar"]);
    });

    it("cada ruta lleva su componente y su título", () => {
        expect(routes.map((route) => [route.title, route.component])).toEqual([
            ["Pagos recurrentes · Zephyrus", RecurringListPageComponent],
            ["Nuevo pago recurrente · Zephyrus", RecurringFormPageComponent],
            ["Pago recurrente · Zephyrus", RecurringDetailPageComponent],
            ["Editar pago recurrente · Zephyrus", RecurringFormPageComponent],
            ["Confirmar pago · Zephyrus", ConfirmFormPageComponent],
        ]);
        expect(routes[0]?.pathMatch).toBe("full");
        expect(new Set(routes.map((route) => route.title)).size).toBe(5);
    });

    it("alta y edición declaran su modo", () => {
        expect(routes[1]?.data).toEqual({ mode: "create" });
        expect(routes[3]?.data).toEqual({ mode: "edit" });
    });

    it("alta, edición y confirmación exigen escritura y preguntan antes de salir con cambios", () => {
        for (const index of [1, 3, 4]) {
            expect(routes[index]?.canActivate).toEqual([recurringWriteGuard]);
            expect(routes[index]?.canDeactivate).toEqual([unsavedRecurringChangesGuard]);
        }
        for (const index of [0, 2]) {
            expect(routes[index]?.canActivate).toBeUndefined();
            expect(routes[index]?.canDeactivate).toBeUndefined();
        }
    });
});
