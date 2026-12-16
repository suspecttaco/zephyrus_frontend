import { Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query } from "@app/testing/dom";
import { ID } from "../account-fixtures";
import { movement, OTHER_ID } from "./movement-fixtures";
import type { Movement } from "./movement-model";
import { MovementRowComponent } from "./movement-row.component";

@Component({
    imports: [MovementRowComponent],
    template: `<zx-movement-row [movement]="movement()" [accountId]="accountId" [names]="names" [index]="index()" />`,
})
class HostComponent {
    readonly movement = input.required<Movement>();
    readonly index = input(0);
    readonly accountId = ID;
    readonly names = new Map([[OTHER_ID, "Ahorro"]]);
}

function render(data: Movement, index = 0) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentRef.setInput("movement", data);
    fixture.componentRef.setInput("index", index);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const row = query(el, "zx-movement-row");
    const amount = query(row, "span.font-mono");
    return {
        row,
        text: () => row.textContent.replace(/\s+/g, " ").trim(),
        amount,
        visible: () => query(amount, "[aria-hidden='true']").textContent.trim(),
        accessible: () => query(amount, ".sr-only").textContent.trim(),
        icon: () => query(row, ".material-symbols-outlined").textContent.trim(),
    };
}

describe("MovementRowComponent", () => {
    it("egreso de 125000 centavos: «−$1,250.00», texto accesible «Egreso de $1,250.00», tono de error", () => {
        const view = render(movement({ amountInCents: 125_000 }));
        expect(view.visible()).toBe("−$1,250.00");
        expect(view.accessible()).toBe("Egreso de $1,250.00");
        expect(view.amount.classList.contains("text-error")).toBe(true);
        expect(view.icon()).toBe("north_east");
    });

    it("ingreso: «+$…», tono de éxito, icono south_west y «Ingreso de …»", () => {
        const view = render(movement({ type: "INCOME", amountInCents: 5_000_000 }));
        expect(view.visible()).toBe("+$50,000.00");
        expect(view.accessible()).toBe("Ingreso de $50,000.00");
        expect(view.amount.classList.contains("text-success")).toBe(true);
        expect(view.icon()).toBe("south_west");
    });

    it("transferencia enviada: título con la cuenta destino, −, tono neutro y swap_horiz", () => {
        const view = render(
            movement({ type: "TRANSFER", description: "", accountId: ID, destinationAccountId: OTHER_ID }),
        );
        expect(view.text()).toContain("Transferencia a Ahorro");
        expect(view.visible()).toBe("−$1,250.00");
        expect(view.accessible()).toBe("Transferencia enviada de $1,250.00");
        expect(view.amount.classList.contains("text-on-surface")).toBe(true);
        expect(view.icon()).toBe("swap_horiz");
    });

    it("transferencia recibida: «Transferencia de Ahorro» y +", () => {
        const view = render(
            movement({ type: "TRANSFER", description: "", accountId: OTHER_ID, destinationAccountId: ID }),
        );
        expect(view.text()).toContain("Transferencia de Ahorro");
        expect(view.visible()).toBe("+$1,250.00");
        expect(view.accessible()).toBe("Transferencia recibida de $1,250.00");
    });

    it("la descripción vacía cae a la categoría y la muestra también como insignia", () => {
        const view = render(movement({ description: "", category: "RENT" }));
        expect(query(view.row, ".font-title").textContent.trim()).toBe("Renta");
        expect(query(view.row, "zx-badge").textContent.trim()).toBe("Renta");
    });

    it("la descripción vacía sin categoría cae al tipo", () => {
        expect(query(render(movement({ description: "" })).row, ".font-title").textContent.trim()).toBe("Egreso");
    });

    it("la fecha de hoy se muestra como «Hoy» y una anterior como «2 dic»", () => {
        expect(render(movement({ date: "2026-12-06T15:00:00.000Z" })).text()).toContain("Hoy");
        TestBed.resetTestingModule();
        expect(render(movement({ date: "2026-12-02T15:00:00.000Z" })).text()).toContain("2 dic");
    });

    it("marcas de lectura: por cobrar a una persona, a varias, cobro de deuda y préstamo en efectivo", () => {
        const debt = { debtId: "d", amountInCents: 100, remainingInCents: 100, status: "ACTIVE" as const };
        expect(render(movement({ receivable: [{ ...debt, contactName: "Tía Marta" }] })).text()).toContain(
            "Por cobrar a Tía Marta",
        );
        TestBed.resetTestingModule();
        expect(
            render(
                movement({
                    receivable: [
                        { ...debt, contactName: "A" },
                        { ...debt, contactName: "B" },
                    ],
                }),
            ).text(),
        ).toContain("Por cobrar a 2 personas");
        TestBed.resetTestingModule();
        expect(
            render(
                movement({ type: "INCOME", reimbursement: { debtId: "d", collectionId: "c", kind: "EXPENSE" } }),
            ).text(),
        ).toContain("Cobro de deuda");
        TestBed.resetTestingModule();
        expect(render(movement({ cashLoan: { debtId: "d" } })).text()).toContain("Préstamo en efectivo");
    });

    it("la entrada escalonada usa zx-item-in con --zx-index", () => {
        const view = render(movement(), 4);
        expect(view.row.classList.contains("zx-item-in")).toBe(true);
        expect(view.row.style.getPropertyValue("--zx-index")).toBe("4");
        expect(view.row.getAttribute("role")).toBe("listitem");
    });
});

describe("MovementRowComponent: extraBadges", () => {
    function renderWith(extra: { text: string; tone: "info" | "warning"; icon?: string }[] | undefined) {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
                { provide: TIME_ZONE, useValue: "America/Mexico_City" },
            ],
        });
        const fixture = TestBed.createComponent(MovementRowComponent);
        fixture.componentRef.setInput("movement", movement({ category: "GROCERIES" }));
        if (extra !== undefined) {
            fixture.componentRef.setInput("extraBadges", extra);
        }
        fixture.detectChanges();
        return [...(fixture.nativeElement as HTMLElement).querySelectorAll("zx-badge")].map((badge) =>
            badge.textContent.replace(/\s+/g, " ").trim(),
        );
    }

    it("por defecto no añade insignias y la fila de F5 queda igual", () => {
        expect(renderWith(undefined)).toEqual(["Supermercado"]);
    });

    it("concatena las insignias adicionales al final, con su icono", () => {
        const badges = renderWith([{ text: "En proceso", tone: "warning", icon: "schedule" }]);
        expect(badges).toEqual(["Supermercado", "scheduleEn proceso"]);
    });
});

describe("MovementRowComponent: enlaces a la deuda por cobrar", () => {
    const debt = {
        debtId: "c3000000-0000-4000-8000-000000000001",
        amountInCents: 100,
        remainingInCents: 100,
        status: "ACTIVE" as const,
    };

    function renderRow(data: Movement, canWrite = true) {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
                { provide: TIME_ZONE, useValue: "America/Mexico_City" },
            ],
        });
        const fixture = TestBed.createComponent(MovementRowComponent);
        fixture.componentRef.setInput("movement", data);
        fixture.componentRef.setInput("accountId", ID);
        fixture.componentRef.setInput("canWrite", canWrite);
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    it("una deuda por cobrar enlaza su insignia al detalle de esa deuda", () => {
        const el = renderRow(movement({ receivable: [{ ...debt, contactName: "Tía Marta" }] }));
        const link = el.querySelector<HTMLAnchorElement>("[data-testid='debt-badge-link']");
        expect(link?.getAttribute("href")).toBe(`/personas/deudas/${debt.debtId}`);
        expect(link?.getAttribute("aria-label")).toBe("Por cobrar a Tía Marta: ver la deuda");
        expect(link?.classList.contains("min-h-11")).toBe(true);
    });

    it("varias deudas dejan la insignia sin enlace y listan un enlace por persona", () => {
        const el = renderRow(
            movement({
                receivable: [
                    { ...debt, contactName: "A" },
                    { ...debt, debtId: "c3000000-0000-4000-8000-000000000002", contactName: "B" },
                ],
            }),
        );
        expect(el.querySelector("[data-testid='debt-badge-link']")).toBeNull();
        const links = [...el.querySelectorAll<HTMLAnchorElement>("[data-testid='receivable-link']")];
        expect(links.map((link) => link.getAttribute("href"))).toEqual([
            "/personas/deudas/c3000000-0000-4000-8000-000000000001",
            "/personas/deudas/c3000000-0000-4000-8000-000000000002",
        ]);
        expect(links.map((link) => link.getAttribute("aria-label"))).toEqual([
            "Ver la deuda de A",
            "Ver la deuda de B",
        ]);
    });

    it("«Cobro de deuda» y «Préstamo en efectivo» enlazan a su deuda", () => {
        const reimbursement = renderRow(
            movement({ type: "INCOME", reimbursement: { debtId: debt.debtId, collectionId: "c", kind: "EXPENSE" } }),
        );
        expect(reimbursement.querySelector("[data-testid='debt-badge-link']")?.getAttribute("href")).toBe(
            `/personas/deudas/${debt.debtId}`,
        );
        TestBed.resetTestingModule();
        const loan = renderRow(movement({ cashLoan: { debtId: debt.debtId } }));
        expect(loan.querySelector("[data-testid='debt-badge-link']")?.getAttribute("href")).toBe(
            `/personas/deudas/${debt.debtId}`,
        );
    });

    it("«Registrar deuda» solo en un egreso sin préstamo ni transferencia y con escritura", () => {
        const expense = renderRow(movement());
        const action = expense.querySelector<HTMLAnchorElement>("[data-testid='register-debt']");
        expect(action?.getAttribute("href")).toBe(
            `/personas/deudas/nueva?origen=movimiento&movimiento=${movement().id}&cuenta=${movement().accountId}`,
        );
        expect(action?.getAttribute("aria-label")).toContain("Registrar deuda por cobrar");
        TestBed.resetTestingModule();
        expect(renderRow(movement({ type: "INCOME" })).querySelector("[data-testid='register-debt']")).toBeNull();
        TestBed.resetTestingModule();
        expect(
            renderRow(movement({ cashLoan: { debtId: debt.debtId } })).querySelector("[data-testid='register-debt']"),
        ).toBeNull();
        TestBed.resetTestingModule();
        expect(
            renderRow(movement({ type: "TRANSFER", destinationAccountId: OTHER_ID })).querySelector(
                "[data-testid='register-debt']",
            ),
        ).toBeNull();
        TestBed.resetTestingModule();
        expect(renderRow(movement(), false).querySelector("[data-testid='register-debt']")).toBeNull();
    });
});
