import { BalancesLayoutComponent } from "./balances-layout.component";
import { BalancesPageComponent } from "./balances-page.component";
import { BalancesState } from "./balances-state.service";
import BALANCES_DEFAULT, { BALANCES_ROUTES } from "./balances.routes";
import { MySharePageComponent } from "./my-share-page.component";

describe("BALANCES_ROUTES", () => {
    it("un marco compartido con los hijos en orden: balances, mi-parte y comodín", () => {
        expect(BALANCES_ROUTES).toHaveLength(1);
        const [frame] = BALANCES_ROUTES;
        expect(frame.component).toBe(BalancesLayoutComponent);
        expect(frame.children?.map((route) => route.path)).toEqual(["", "mi-parte", "**"]);
    });

    it("cada hijo lleva su título y su componente", () => {
        const [main, mine, wildcard] = BALANCES_ROUTES[0].children ?? [];
        expect(main.title).toBe("Balances y plan · Zephyrus");
        expect(main.component).toBe(BalancesPageComponent);
        expect(main.pathMatch).toBe("full");
        expect(mine.title).toBe("Mi parte · Zephyrus");
        expect(mine.component).toBe(MySharePageComponent);
        expect(wildcard.redirectTo).toBe("");
    });

    it("el estado vive en el alcance de la ruta, sin guardas de rol ni de cambios sin guardar", () => {
        const [frame] = BALANCES_ROUTES;
        expect(frame.providers).toEqual([BalancesState]);
        for (const route of [frame, ...(frame.children ?? [])]) {
            expect(route.canActivate).toBeUndefined();
            expect(route.canDeactivate).toBeUndefined();
        }
    });

    it("la exportación por omisión es la misma lista", () => {
        expect(BALANCES_DEFAULT).toBe(BALANCES_ROUTES);
    });
});
