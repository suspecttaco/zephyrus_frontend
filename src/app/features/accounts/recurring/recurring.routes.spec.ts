import { writeAccessGuard } from "../accounts.guards";
import { RecurringDetailPageComponent } from "./recurring-detail-page.component";
import { RecurringListPageComponent } from "./recurring-list-page.component";
import routes from "./recurring.routes";

describe("recurring.routes", () => {
    it("declara las cinco rutas en orden, con `nuevo` antes de `:id`", () => {
        expect(routes.map((route) => route.path)).toEqual(["", "nuevo", ":id", ":id/editar", ":id/confirmar"]);
    });

    it("solo la lista y el detalle tienen página y título; el resto son enlaces anteriores sin vista", () => {
        expect(routes.map((route) => [route.title, route.component])).toEqual([
            ["Pagos recurrentes · Zephyrus", RecurringListPageComponent],
            [undefined, undefined],
            ["Pago recurrente · Zephyrus", RecurringDetailPageComponent],
            [undefined, undefined],
            [undefined, undefined],
        ]);
        expect(routes[0]?.pathMatch).toBe("full");
    });

    it("alta, edición y confirmación exigen escritura y redirigen al modal sin guarda de salida", () => {
        for (const index of [1, 3, 4]) {
            expect(routes[index]?.canActivate).toHaveLength(2);
            expect(routes[index]?.canActivate?.[0]).toBe(writeAccessGuard);
            expect(routes[index]?.canDeactivate).toBeUndefined();
        }
        for (const index of [0, 2]) {
            expect(routes[index]?.canActivate).toBeUndefined();
        }
    });
});
