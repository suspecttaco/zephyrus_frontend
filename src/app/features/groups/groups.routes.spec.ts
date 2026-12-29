import routes from "./groups.routes";

describe("groups.routes", () => {
    it("trae las seis rutas en orden, con `nuevo` antes de `:id`", () => {
        expect(routes.map((route) => route.path)).toEqual([
            "",
            "nuevo",
            ":id",
            ":id/editar",
            ":id/invitar",
            ":id/miembros/nuevo",
        ]);
    });

    it("solo la lista y el detalle tienen título y vista; las demás solo redirigen al modal", () => {
        const [list, create, detail, edit, invite, legacy] = routes;
        expect(list.title).toBe("Grupo familiar · Zaldeo");
        expect(detail.title).toBe("Detalle del grupo · Zaldeo");
        for (const route of [list, detail]) {
            expect(route.component).toBeDefined();
        }
        for (const route of [create, edit, invite, legacy]) {
            expect(route.component).toBeUndefined();
            expect(route.title).toBeUndefined();
            expect(route.children).toEqual([]);
            expect(route.canActivate).toHaveLength(1);
            expect(route.canDeactivate).toBeUndefined();
        }
    });
});
