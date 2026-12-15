import routes from "./expenses.routes";
import { expenseCreateGuard, unsavedExpenseChangesGuard } from "./expenses.guards";

describe("expenses.routes", () => {
    it("tres rutas en orden, con `nuevo` antes de `:id`, y sus títulos", () => {
        expect(routes.map((route) => route.path)).toEqual(["", "nuevo", ":id"]);
        expect(routes.map((route) => route.title)).toEqual([
            "Gastos del grupo · Zephyrus",
            "Registrar gasto del grupo · Zephyrus",
            "Detalle del gasto · Zephyrus",
        ]);
    });

    it("solo el alta lleva guardas de rol y de cambios sin guardar", () => {
        expect(routes[0]?.pathMatch).toBe("full");
        expect(routes[1]?.canActivate).toEqual([expenseCreateGuard]);
        expect(routes[1]?.canDeactivate).toEqual([unsavedExpenseChangesGuard]);
        expect(routes[0]?.canActivate).toBeUndefined();
        expect(routes[2]?.canActivate).toBeUndefined();
        expect(routes[2]?.canDeactivate).toBeUndefined();
    });
});
