import { Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { ID } from "../account-fixtures";
import { globalMovement, movement, OTHER_ID } from "./movement-fixtures";
import type { GlobalMovement, Movement } from "./movement-model";
import { MovementRowComponent } from "./movement-row.component";

@Component({
    imports: [MovementRowComponent],
    template: `<zx-movement-row
        [movement]="movement()"
        [accountId]="accountId"
        [scope]="scope()"
        [canWrite]="canWrite()"
        [editQuery]="editQuery()"
        (removeRequested)="removed = $event"
    />`,
})
class HostComponent {
    readonly movement = input.required<Movement | GlobalMovement>();
    readonly scope = input<"account" | "global">("account");
    readonly canWrite = input(true);
    readonly editQuery = input<Record<string, string>>({});
    readonly accountId = ID;
    removed: Movement | GlobalMovement | null = null;
}

function render(
    data: Movement | GlobalMovement,
    extra: Partial<Record<"scope" | "canWrite" | "editQuery", unknown>> = {},
) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentRef.setInput("movement", data);
    for (const [name, value] of Object.entries(extra)) {
        fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        el,
        host: fixture.componentInstance,
        router: TestBed.inject(Router),
        edit: () => el.querySelector<HTMLAnchorElement>("[data-testid='edit-movement']"),
        remove: () => el.querySelector<HTMLButtonElement>("[data-testid='delete-movement']"),
        reason: () => el.querySelector("[data-testid='delete-reason']"),
    };
}

describe("MovementRowComponent: acciones", () => {
    it("sin permiso de escritura no pinta acciones", () => {
        const view = render(movement(), { canWrite: false });
        expect(view.edit()).toBeNull();
        expect(view.remove()).toBeNull();
    });

    it("pinta «Editar» como enlace a la ruta de edición con la cuenta dueña y el nombre accesible", () => {
        const view = render(movement({ accountId: OTHER_ID, description: "Súper" }));
        const link = view.edit();
        expect(link?.getAttribute("aria-label")).toBe("Editar movimiento: Súper");
        expect(view.router.serializeUrl(view.router.parseUrl(link?.getAttribute("href") ?? ""))).toBe(
            `/movimientos/5c1d4f0a-1111-4b7b-9a63-0d3a5b9c7e01/editar?cuenta=${OTHER_ID}`,
        );
        expect(view.remove()?.getAttribute("aria-label")).toBe("Eliminar movimiento: Súper");
        expect(view.remove()?.disabled).toBe(false);
        expect(view.reason()).toBeNull();
    });

    it("conserva el origen y los filtros que pasa la lista global en la consulta de edición", () => {
        const view = render(globalMovement(), {
            scope: "global",
            editQuery: { origen: "movimientos", volver: "tipo=EGRESO" },
        });
        const href = view.edit()?.getAttribute("href") ?? "";
        expect(href).toContain("origen=movimientos");
        expect(href).toContain("volver=tipo%3DEGRESO");
        expect(href).toContain("cuenta=");
    });

    it("«Eliminar» emite el movimiento para que el contenedor confirme", () => {
        const data = movement();
        const view = render(data);
        queryButton(view.el, "[data-testid='delete-movement']").click();
        expect(view.host.removed).toBe(data);
    });

    it("una transferencia se edita y «Eliminar» queda deshabilitado con el motivo enlazado", () => {
        const view = render(movement({ type: "TRANSFER", destinationAccountId: OTHER_ID }));
        expect(view.edit()).not.toBeNull();
        expect(view.remove()?.disabled).toBe(true);
        expect(view.reason()?.textContent.trim()).toBe(
            "Una transferencia no se puede eliminar; edítala o registra una transferencia en sentido contrario.",
        );
        expect(view.remove()?.getAttribute("aria-describedby")).toBe(view.reason()?.id);
    });

    it("un cobro de deuda oculta «Editar» y deshabilita «Eliminar» con motivo", () => {
        const view = render(
            movement({ type: "INCOME", reimbursement: { debtId: OTHER_ID, collectionId: ID, kind: "EXPENSE" } }),
        );
        expect(view.edit()).toBeNull();
        expect(view.remove()?.disabled).toBe(true);
        expect(view.reason()?.textContent).toContain("cobro de deuda");
    });

    it("un préstamo en efectivo se puede editar pero no eliminar", () => {
        const view = render(movement({ cashLoan: { debtId: OTHER_ID } }));
        expect(view.edit()).not.toBeNull();
        expect(view.remove()?.disabled).toBe(true);
        expect(query(view.el, "[data-testid='delete-reason']").textContent).toContain("préstamo en efectivo");
    });

    it("con deudas por cobrar «Eliminar» queda deshabilitado con motivo", () => {
        const view = render(
            movement({
                receivable: [
                    { debtId: OTHER_ID, contactName: "Rea", amountInCents: 1, remainingInCents: 1, status: "ACTIVE" },
                ],
            }),
        );
        expect(view.remove()?.disabled).toBe(true);
        expect(view.reason()?.textContent).toContain("deudas por cobrar");
    });
});
