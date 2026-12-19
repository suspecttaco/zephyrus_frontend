import { Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { ID } from "../account-fixtures";
import { globalMovement, movement } from "./movement-fixtures";
import type { GlobalMovement, Movement } from "./movement-model";
import { MovementRowComponent } from "./movement-row.component";

@Component({
    imports: [MovementRowComponent],
    template: `<zx-movement-row
        [movement]="movement()"
        [accountId]="accountId()"
        [scope]="scope()"
        [density]="density()"
    />`,
})
class HostComponent {
    readonly movement = input.required<Movement | GlobalMovement>();
    readonly scope = input<"account" | "global">("global");
    readonly accountId = input(ID);
    readonly density = input<"default" | "compact">("default");
}

function render(
    data: Movement | GlobalMovement,
    scope: "account" | "global" = "global",
    density: "default" | "compact" = "default",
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
    fixture.componentRef.setInput("scope", scope);
    fixture.componentRef.setInput("density", density);
    fixture.detectChanges();
    const row = query(fixture.nativeElement as HTMLElement, "zx-movement-row");
    const amount = query(row, "span.font-mono");
    return {
        row,
        text: () => spacedText(row),
        visible: () => query(amount, "[aria-hidden='true']").textContent.trim(),
        accessible: () => query(amount, ".sr-only").textContent.trim(),
        icon: () => query(row, ".material-symbols-outlined").textContent.trim(),
    };
}

describe("MovementRowComponent: densidad", () => {
    it("la predeterminada conserva el relleno y el icono de siempre y la compacta los reduce", () => {
        const regular = render(globalMovement());
        expect(regular.row.classList.contains("py-gutter-md")).toBe(true);
        expect(query(regular.row, "span.flex").className).toContain("h-10");
        const amount = regular.visible();
        TestBed.resetTestingModule();
        const compact = render(globalMovement(), "global", "compact");
        expect(compact.row.classList.contains("py-gutter-xs")).toBe(true);
        expect(compact.row.classList.contains("py-gutter-md")).toBe(false);
        expect(query(compact.row, "span.flex").className).toContain("h-8");
        expect(compact.visible()).toBe(amount);
    });
});

describe("MovementRowComponent en modo global", () => {
    it("egreso: «−$…», nombre de la cuenta, fecha corta y tono de error", () => {
        const view = render(globalMovement({ accountName: "Nómina BBVA", amountInCents: 125_000 }));
        expect(view.visible()).toBe("−$1,250.00");
        expect(view.accessible()).toBe("Egreso de $1,250.00");
        expect(view.text()).toContain("Nómina BBVA · Hoy");
    });

    it("ingreso: «+$…» con tono de éxito y su nombre de cuenta", () => {
        const view = render(globalMovement({ type: "INCOME", amountInCents: 5_000_000, accountName: "Ahorro" }));
        expect(view.visible()).toBe("+$50,000.00");
        expect(view.accessible()).toBe("Ingreso de $50,000.00");
        expect(view.text()).toContain("Ahorro · Hoy");
        expect(view.icon()).toBe("south_west");
    });

    it("transferencia: una sola fila «Origen → Destino», sin signo ni color de ingreso o egreso", () => {
        const view = render(
            globalMovement({
                type: "TRANSFER",
                description: "",
                accountName: "Nómina BBVA",
                destinationAccountId: "x",
                destinationAccountName: "Ahorro",
                amountInCents: 50_000,
            }),
        );
        expect(view.visible()).toBe("$500.00");
        expect(view.accessible()).toBe("Transferencia de $500.00 de Nómina BBVA a Ahorro");
        expect(view.text()).toContain("Nómina BBVA → Ahorro");
        expect(view.icon()).toBe("swap_horiz");
        const amount = query(view.row, "span.font-mono");
        expect(amount.classList.contains("text-on-surface")).toBe(true);
        expect(amount.classList.contains("text-error")).toBe(false);
        expect(amount.classList.contains("text-success")).toBe(false);
    });

    it("conserva categoría y marcas como en la lista de una cuenta", () => {
        const debt = { debtId: "d", amountInCents: 100, remainingInCents: 100, status: "ACTIVE" as const };
        const view = render(
            globalMovement({
                category: "RENT",
                receivable: [{ ...debt, contactName: "Tía Marta" }],
                cashLoan: { debtId: "d" },
            }),
        );
        expect(view.text()).toContain("Renta");
        expect(view.text()).toContain("Por cobrar a Tía Marta");
        expect(view.text()).toContain("Préstamo en efectivo");
    });

    it("con scope=account el render es el de F5 aunque el movimiento traiga nombres", () => {
        const view = render(
            globalMovement({ type: "TRANSFER", description: "", accountId: ID, destinationAccountId: "o" }),
            "account",
        );
        expect(view.accessible()).toBe("Transferencia enviada de $1,250.00");
        expect(view.visible()).toBe("−$1,250.00");
    });

    it("con scope=global y un movimiento sin nombres de cuenta cae al render de la cuenta", () => {
        const view = render(movement({ type: "INCOME", amountInCents: 100 }), "global");
        expect(view.accessible()).toBe("Ingreso de $1.00");
    });
});
