import type { Route } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { DebtDetailPageComponent } from "./debt-detail-page.component";
import { DebtsListPageComponent } from "./debts-list-page.component";
import { PeopleFrameComponent } from "./people-frame.component";
import { PeopleListPageComponent } from "./people-list-page.component";
import { peopleWriteGuard } from "./people.guards";
import PEOPLE_DEFAULT, { PEOPLE_ROUTES } from "./people.routes";
import { PersonDetailPageComponent } from "./person-detail-page.component";
import { BulkCollectDialogComponent } from "./bulk-collect-dialog.component";
import { ContactFormDialogComponent } from "./contact-form-dialog.component";
import { PersonalDebtFormDialogComponent } from "./personal-debt-form-dialog.component";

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
        expect(list.title).toBe("Contactos · Zaldeo");
        expect(list.component).toBe(PeopleListPageComponent);
        expect(debts.path).toBe("deudas");
        expect(debts.pathMatch).toBe("full");
        expect(debts.title).toBe("Deudas por cobrar · Zaldeo");
        expect(debts.component).toBe(DebtsListPageComponent);
    });

    it("cada pantalla con vista lleva su título y componente", () => {
        const byPath = new Map(PEOPLE_ROUTES.map((route) => [route.path, route]));
        const at = (path: string): Route => byPath.get(path) ?? { path };
        expect(at("deudas/:id").title).toBe("Deuda por cobrar · Zaldeo");
        expect(at("deudas/:id").component).toBe(DebtDetailPageComponent);
        expect(at(":id").title).toBe("Contacto · Zaldeo");
        expect(at(":id").component).toBe(PersonDetailPageComponent);
        expect(at("**").redirectTo).toBe("");
    });

    it("los formularios anteriores solo redirigen al modal: sin vista, sin título y con una guarda", () => {
        const byPath = new Map(PEOPLE_ROUTES.map((route) => [route.path, route]));
        for (const path of ["nueva", "deudas/nueva", ":id/editar"]) {
            const route = byPath.get(path) ?? { path };
            expect(route.component).toBeUndefined();
            expect(route.title).toBeUndefined();
            expect(route.children).toEqual([]);
            expect(route.canActivate).toHaveLength(1);
            expect(route.canDeactivate).toBeUndefined();
        }
        for (const path of ["deudas/:id", ":id"]) {
            expect(byPath.get(path)?.canActivate).toBeUndefined();
            expect(byPath.get(path)?.canDeactivate).toBeUndefined();
        }
    });

    it("la exportación por omisión es la misma lista", () => {
        expect(PEOPLE_DEFAULT).toBe(PEOPLE_ROUTES);
    });
});

describe("rutas auxiliares de contactos y deuda personal", () => {
    it("`contacto` ofrece alta y edición de 32 rem con guarda de rol y de descarte", async () => {
        const { default: modal } = await import("./contact-modal.routes");
        expect(modal.map((route) => route.path)).toEqual(["nuevo", ":id/editar", ":id/cobrar"]);
        for (const route of modal.slice(0, 2)) {
            expect(route.canActivate).toEqual([peopleWriteGuard]);
            expect(route.canDeactivate).toEqual([modalLeaveGuard]);
            const config = (route.data as { modal: ModalRouteData; readOnly: string }).modal;
            expect(config.size).toBe("lg");
            expect(config.discard?.discardTitle).toBe("¿Salir sin guardar?");
            expect(await config.load()).toBe(ContactFormDialogComponent);
            expect((route.data as { readOnly: string }).readOnly).toBe("person");
        }
    });

    it("`contacto/:id/cobrar` es un diálogo de 42 rem con guarda de rol y de descarte", async () => {
        const { default: modal } = await import("./contact-modal.routes");
        const route = modal[2];
        expect(route.canActivate).toEqual([peopleWriteGuard]);
        expect(route.canDeactivate).toEqual([modalLeaveGuard]);
        const config = (route.data as { modal: ModalRouteData }).modal;
        expect(config.size).toBe("2xl");
        expect(config.discard?.discardTitle).toBe("¿Salir sin cobrar?");
        expect(await config.load()).toBe(BulkCollectDialogComponent);
        expect((route.data as { readOnly: string }).readOnly).toBe("collect");
    });

    it("`deuda-personal/nueva` es un diálogo de 42 rem con guarda de rol y de descarte", async () => {
        const { default: modal } = await import("./personal-debt-modal.routes");
        expect(modal.map((route) => route.path)).toEqual(["nueva"]);
        const [route] = modal;
        expect(route.canActivate).toEqual([peopleWriteGuard]);
        expect(route.canDeactivate).toEqual([modalLeaveGuard]);
        const config = (route.data as { modal: ModalRouteData }).modal;
        expect(config.size).toBe("2xl");
        expect(config.discard?.discardTitle).toBe("¿Salir sin registrar la deuda?");
        expect(await config.load()).toBe(PersonalDebtFormDialogComponent);
        expect((route.data as { readOnly: string }).readOnly).toBe("debt");
    });
});
