import type { Route } from "@angular/router";
import { DebtDetailPageComponent } from "./debt-detail-page.component";
import { DebtFormPageComponent } from "./debt-form-page.component";
import { DebtsListPageComponent } from "./debts-list-page.component";
import { PeopleFrameComponent } from "./people-frame.component";
import { PeopleListPageComponent } from "./people-list-page.component";
import { peopleWriteGuard, unsavedDebtGuard, unsavedPersonGuard } from "./people.guards";
import PEOPLE_DEFAULT, { PEOPLE_ROUTES } from "./people.routes";
import { PersonDetailPageComponent } from "./person-detail-page.component";
import { PersonFormPageComponent } from "./person-form-page.component";

describe("PEOPLE_ROUTES", () => {
    it("el orden pone lo literal antes de :id y deudas/nueva antes de deudas/:id", () => {
        expect(PEOPLE_ROUTES.map((route) => route.path)).toEqual([
            "",
            "nueva",
            "deudas/nueva",
            "deudas/:id",
            ":id/editar",
            ":id",
            "**",
        ]);
    });

    it("el marco agrupa la lista de personas y la de deudas con sus títulos", () => {
        const frame = PEOPLE_ROUTES[0];
        expect(frame.component).toBe(PeopleFrameComponent);
        const [list, debts] = frame.children ?? [];
        expect(list.path).toBe("");
        expect(list.pathMatch).toBe("full");
        expect(list.title).toBe("Contactos · Zephyrus");
        expect(list.component).toBe(PeopleListPageComponent);
        expect(debts.path).toBe("deudas");
        expect(debts.pathMatch).toBe("full");
        expect(debts.title).toBe("Deudas por cobrar · Zephyrus");
        expect(debts.component).toBe(DebtsListPageComponent);
    });

    it("cada pantalla lleva su título y componente", () => {
        const byPath = new Map(PEOPLE_ROUTES.map((route) => [route.path, route]));
        const at = (path: string): Route => byPath.get(path) ?? { path };
        expect(at("nueva").title).toBe("Agregar contacto · Zephyrus");
        expect(at("nueva").component).toBe(PersonFormPageComponent);
        expect(at("deudas/nueva").title).toBe("Registrar deuda · Zephyrus");
        expect(at("deudas/nueva").component).toBe(DebtFormPageComponent);
        expect(at("deudas/:id").title).toBe("Deuda por cobrar · Zephyrus");
        expect(at("deudas/:id").component).toBe(DebtDetailPageComponent);
        expect(at(":id/editar").title).toBe("Editar contacto · Zephyrus");
        expect(at(":id").title).toBe("Contacto · Zephyrus");
        expect(at(":id").component).toBe(PersonDetailPageComponent);
        expect(at("**").redirectTo).toBe("");
    });

    it("solo los formularios llevan guarda de rol y de cambios sin guardar", () => {
        const byPath = new Map(PEOPLE_ROUTES.map((route) => [route.path, route]));
        const at = (path: string): Route => byPath.get(path) ?? { path };
        expect(at("nueva").canActivate).toEqual([peopleWriteGuard]);
        expect(at("nueva").canDeactivate).toEqual([unsavedPersonGuard]);
        expect(at(":id/editar").canDeactivate).toEqual([unsavedPersonGuard]);
        expect(at("deudas/nueva").canActivate).toEqual([peopleWriteGuard]);
        expect(at("deudas/nueva").canDeactivate).toEqual([unsavedDebtGuard]);
        for (const path of ["deudas/:id", ":id"]) {
            expect(at(path).canActivate).toBeUndefined();
            expect(at(path).canDeactivate).toBeUndefined();
        }
    });

    it("la exportación por omisión es la misma lista", () => {
        expect(PEOPLE_DEFAULT).toBe(PEOPLE_ROUTES);
    });
});
