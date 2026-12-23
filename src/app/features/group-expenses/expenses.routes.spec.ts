import routes from "./expenses.routes";

describe("expenses.routes", () => {
    it("cuatro rutas en orden, con `nuevo` y `:id/editar` antes de `:id`", () => {
        expect(routes.map((route) => route.path)).toEqual(["", "nuevo", ":id/editar", ":id"]);
    });

    it("la lista y el detalle tienen título y vista; el alta y la edición solo redirigen al modal", () => {
        const [list, create, edit, detail] = routes;
        expect(list.pathMatch).toBe("full");
        expect(list.title).toBe("Gastos del grupo · Zephyrus");
        expect(detail.title).toBe("Detalle del gasto · Zephyrus");
        expect(list.component).toBeDefined();
        expect(detail.component).toBeDefined();
        for (const route of [create, edit]) {
            expect(route.component).toBeUndefined();
            expect(route.title).toBeUndefined();
            expect(route.children).toEqual([]);
            expect(route.canActivate).toHaveLength(1);
            expect(route.canDeactivate).toBeUndefined();
        }
    });
});
