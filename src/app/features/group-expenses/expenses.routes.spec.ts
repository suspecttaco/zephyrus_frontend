import routes from "./expenses.routes";
import { expenseCreateGuard, expenseEditGuard, unsavedExpenseChangesGuard } from "./expenses.guards";

describe("expenses.routes", () => {
    it("cuatro rutas en orden, con `nuevo` y `:id/editar` antes de `:id`, y sus títulos", () => {
        expect(routes.map((route) => route.path)).toEqual(["", "nuevo", ":id/editar", ":id"]);
        expect(routes.map((route) => route.title)).toEqual([
            "Gastos del grupo · Zephyrus",
            "Registrar gasto del grupo · Zephyrus",
            "Editar gasto del grupo · Zephyrus",
            "Detalle del gasto · Zephyrus",
        ]);
    });

    it("solo el alta lleva guardas de rol y de cambios sin guardar", () => {
        expect(routes[0]?.pathMatch).toBe("full");
        expect(routes[1]?.canActivate).toEqual([expenseCreateGuard]);
        expect(routes[1]?.canDeactivate).toEqual([unsavedExpenseChangesGuard]);
        expect(routes[0]?.canActivate).toBeUndefined();
        expect(routes[3]?.canActivate).toBeUndefined();
        expect(routes[3]?.canDeactivate).toBeUndefined();
    });

    it("la edición lleva su propia guarda de rol y la de cambios sin guardar", () => {
        expect(routes[2]?.canActivate).toEqual([expenseEditGuard]);
        expect(routes[2]?.canDeactivate).toEqual([unsavedExpenseChangesGuard]);
    });
});
