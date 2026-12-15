import routes from "./groups.routes";
import { groupCreateGuard, unsavedGroupChangesGuard } from "./groups.guards";

describe("groups.routes", () => {
    it("trae las cinco rutas en orden, con `nuevo` antes de `:id`", () => {
        expect(routes.map((route) => route.path)).toEqual(["", "nuevo", ":id", ":id/editar", ":id/miembros/nuevo"]);
    });

    it("cada ruta tiene su título", () => {
        expect(routes.map((route) => route.title)).toEqual([
            "Grupo familiar · Zephyrus",
            "Nuevo grupo · Zephyrus",
            "Detalle del grupo · Zephyrus",
            "Editar grupo · Zephyrus",
            "Agregar miembro · Zephyrus",
        ]);
    });

    it("solo el alta lleva la guarda de rol y las tres pantallas de formulario la de cambios sin guardar", () => {
        const [list, create, detail, edit, add] = routes;
        expect(create.canActivate).toEqual([groupCreateGuard]);
        expect(list.canActivate).toBeUndefined();
        expect(detail.canActivate).toBeUndefined();
        expect(edit.canActivate).toBeUndefined();
        expect(add.canActivate).toBeUndefined();
        expect(create.canDeactivate).toEqual([unsavedGroupChangesGuard]);
        expect(edit.canDeactivate).toEqual([unsavedGroupChangesGuard]);
        expect(add.canDeactivate).toEqual([unsavedGroupChangesGuard]);
        expect(detail.canDeactivate).toBeUndefined();
    });

    it("el modo de la pantalla de formulario viaja en los datos de la ruta", () => {
        expect(routes[1]?.data).toEqual({ mode: "create" });
        expect(routes[3]?.data).toEqual({ mode: "edit" });
    });
});
