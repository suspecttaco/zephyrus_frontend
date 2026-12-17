import { SHOPPING_ROUTES } from "./shopping.routes";

describe("shopping.routes (R1)", () => {
    it("declara índice, detalle y comodín, en ese orden y con sus títulos", () => {
        expect(SHOPPING_ROUTES.map((route) => route.path)).toEqual(["", ":id", "**"]);
        expect(SHOPPING_ROUTES[0]?.title).toBe("Listas compartidas · Zephyrus");
        expect(SHOPPING_ROUTES[0]?.pathMatch).toBe("full");
        expect(SHOPPING_ROUTES[1]?.title).toBe("Lista · Zephyrus");
        expect(SHOPPING_ROUTES[2]?.redirectTo).toBe("");
    });

    it("cada pantalla provee su propio estado de alcance de ruta", () => {
        expect(SHOPPING_ROUTES[0]?.providers).toHaveLength(1);
        expect(SHOPPING_ROUTES[1]?.providers).toHaveLength(1);
    });
});
