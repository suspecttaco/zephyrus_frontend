import { Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query } from "@app/testing/dom";
import { AccountMovementRowComponent } from "./account-movement-row.component";
import { globalMovement } from "./movement-fixtures";
import type { GlobalMovement } from "./movement-model";

@Component({
    imports: [AccountMovementRowComponent],
    template: `<zx-account-movement-row
        scope="global"
        [movement]="movement()"
        [canWrite]="canWrite()"
        [editQuery]="{ origen: 'movimientos' }"
    />`,
})
class HostComponent {
    readonly movement = input.required<GlobalMovement>();
    readonly canWrite = input(true);
}

function render(data: GlobalMovement, canWrite = true) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentRef.setInput("movement", data);
    fixture.componentRef.setInput("canWrite", canWrite);
    fixture.detectChanges();
    const row = query(fixture.nativeElement as HTMLElement, "zx-account-movement-row");
    const text = (node: Element) => node.textContent.replace(/\s+/g, " ").trim();
    return { row, text, subtitle: () => text(query(row, "span.block")) };
}

const DEBT = "9f2e7c3b-2222-4d1a-8c55-6a4b0e1f8d02";

describe("AccountMovementRowComponent: alcance global", () => {
    it("subtítulo de escritorio «{cuenta} · {fecha}» y, solo en móvil, la categoría entre cuenta y fecha", () => {
        const view = render(globalMovement({ accountName: "Ahorro", category: "OTHER", description: "Aporte" }));
        expect(view.subtitle()).toContain("Ahorro · ");
        const hidden = [...query(view.row, "span.block").querySelectorAll("span.md\\:hidden")];
        expect(hidden.map((node) => node.textContent).join("")).toBe("Otro · ");
        expect(view.subtitle()).toBe("Ahorro · Otro · Hoy");
        expect(view.subtitle().indexOf("Ahorro")).toBeLessThan(view.subtitle().indexOf("Otro"));
        expect(query(view.row, "[data-testid='category-chip']").textContent.trim()).toBe("Otro");
    });

    it("transferencia: título, «origen → destino · fecha», importe sin signo y neutro", () => {
        const view = render(
            globalMovement({
                type: "TRANSFER",
                description: "Pago parcial",
                accountName: "Nómina Ana",
                destinationAccountId: DEBT,
                destinationAccountName: "Visa Oro",
                amountInCents: 20_000,
            }),
        );
        expect(query(view.row, "h3").textContent.trim()).toBe("Pago parcial");
        expect(view.subtitle()).toContain("Nómina Ana → Visa Oro · ");
        const amount = query(view.row, "span.font-mono [aria-hidden='true']");
        expect(amount.textContent.trim()).toBe("$200.00");
        expect(query(view.row, "span.font-mono").classList.contains("text-on-surface")).toBe(true);
        expect(query(view.row, "span.font-mono .sr-only").textContent).toContain("Nómina Ana a Visa Oro");
    });

    it("«Por cobrar a X» es un enlace a la deuda; con varias deudas el texto cuenta personas y lista los enlaces", () => {
        const one = render(
            globalMovement({ receivable: [{ debtId: DEBT, contactName: "Carlos Contreras" } as never] }),
        );
        const link = query(one.row, "a[data-testid='debt-chip']");
        expect(link.getAttribute("href")).toBe(`/personas/deudas/${DEBT}`);
        expect(link.textContent.replace(/\s+/g, " ").trim()).toBe("person Por cobrar a Carlos Contreras");
        expect(link.getAttribute("aria-label")).toBe("Por cobrar a Carlos Contreras: ver la deuda");
        expect(query(one.row, "[data-testid='debt-chip-compact']").textContent.trim()).toBe(
            "Por cobrar a Carlos Contreras",
        );
        TestBed.resetTestingModule();
        const many = render(
            globalMovement({
                receivable: [
                    { debtId: DEBT, contactName: "Ana" } as never,
                    { debtId: "d2", contactName: "Beto" } as never,
                ],
            }),
        );
        expect(query(many.row, "[data-testid='debt-chip']").textContent).toContain("Por cobrar a 2 personas");
        expect(
            [...many.row.querySelectorAll("[data-testid='receivable-link']")].map((a) => a.textContent.trim()),
        ).toEqual(["Ana", "Beto"]);
    });

    it("«Cobro de deuda» y «Préstamo en efectivo» son insignias con enlace; el móvil dibuja una sola con prioridad al préstamo", () => {
        const view = render(
            globalMovement({
                type: "INCOME",
                reimbursement: { debtId: DEBT } as never,
                cashLoan: { debtId: "d3" },
            }),
        );
        expect(query(view.row, "[data-testid='reimbursement-chip']").className).toContain("bg-primary-container");
        expect(query(view.row, "[data-testid='reimbursement-chip']").textContent).toContain("Cobro de deuda");
        const loan = query(view.row, "[data-testid='cash-loan-chip']");
        expect(loan.className).toContain("bg-warning-container");
        expect(loan.getAttribute("href")).toBe("/personas/deudas/d3");
        expect(query(view.row, "[data-testid='debt-chip-compact']").textContent.trim()).toBe("Préstamo en efectivo");
    });

    it("acciones: «Editar» con origen, «Registrar deuda» y «Eliminar» bloqueado con su nota; en móvil «Eliminar» y la nota quedan ocultos", () => {
        const view = render(
            globalMovement({ receivable: [{ debtId: DEBT, contactName: "Ana" } as never], description: "Cena" }),
        );
        const edit = query(view.row, "[data-testid='edit-movement']");
        expect(edit.getAttribute("href")).toContain("/movimientos/");
        expect(edit.getAttribute("href")).toContain("origen=movimientos");
        expect(view.text(query(view.row, "[data-testid='register-debt']"))).toBe("receipt_long Registrar deuda");
        const remove = query(view.row, "[data-testid='delete-movement']");
        expect((remove as HTMLButtonElement).disabled).toBe(true);
        expect(remove.classList.contains("hidden")).toBe(true);
        const note = query(view.row, "[data-testid='delete-reason']");
        expect(note.textContent.trim()).toBe("Este movimiento tiene deudas por cobrar y no se puede eliminar.");
        expect(note.classList.contains("hidden")).toBe(true);
    });

    it("un cobro de deuda no se edita ni se registra como deuda y su nota es la del mockup", () => {
        const view = render(globalMovement({ type: "INCOME", reimbursement: { debtId: DEBT } as never }));
        expect(view.row.querySelector("[data-testid='edit-movement']")).toBeNull();
        expect(view.row.querySelector("[data-testid='register-debt']")).toBeNull();
        expect(query(view.row, "[data-testid='delete-reason']").textContent.trim()).toBe(
            "Un cobro de deuda no se puede eliminar.",
        );
    });

    it("un lector no ve acciones", () => {
        const view = render(globalMovement(), false);
        expect(view.row.querySelector("[role='group']")).toBeNull();
    });
});
