import { writeAccessGuard } from "../accounts.guards";
import { InstallmentDetailPageComponent } from "./installment-detail-page.component";
import { InstallmentsPageComponent } from "./installments-page.component";
import routes from "./installments.routes";

describe("installments.routes", () => {
    it("declara lista, enlace anterior de alta y detalle en ese orden, con `nueva` antes de `:id`", () => {
        expect(routes.map((route) => route.path)).toEqual(["", "nueva", ":id"]);
    });

    it("la lista y el detalle llevan su componente y su título", () => {
        expect(routes[0]).toMatchObject({
            title: "Tarjetas y compras a plazos · Zephyrus",
            component: InstallmentsPageComponent,
            pathMatch: "full",
        });
        expect(routes[2]).toMatchObject({
            title: "Compra a plazos · Zephyrus",
            component: InstallmentDetailPageComponent,
        });
        expect(routes[0]?.title).not.toBe(routes[2]?.title);
    });

    it("`nueva` ya no es una página: exige escritura y su segunda guarda redirige al modal", () => {
        expect(routes[1]?.component).toBeUndefined();
        expect(routes[1]?.canDeactivate).toBeUndefined();
        expect(routes[1]?.canActivate).toHaveLength(2);
        expect(routes[1]?.canActivate?.[0]).toBe(writeAccessGuard);
        expect(routes[0]?.canActivate).toBeUndefined();
        expect(routes[2]?.canActivate).toBeUndefined();
    });
});
