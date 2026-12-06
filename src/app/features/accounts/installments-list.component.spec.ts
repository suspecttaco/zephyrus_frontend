import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { NOW, TIME_ZONE } from "@app/shared";
import type { PendingInstallment } from "./account-model";
import { InstallmentsListComponent } from "./installments-list.component";

const LAPTOP: PendingInstallment = {
    purchaseId: "p1",
    description: "Laptop 12 MSI",
    totalInstallments: 12,
    paidInstallments: 3,
    advancedInstallments: 0,
    remainingInstallments: 9,
    monthlyPaymentInCents: 150_000,
    partialPaidInCents: 0,
    nextChargeAmountInCents: 150_000,
    remainingDebtInCents: 1_350_000,
    startDate: "2026-09-01T00:00:00.000Z",
    nextChargeDate: "2027-01-18",
};

@Component({
    imports: [InstallmentsListComponent],
    template: `<zx-installments-list [items]="items()" [total]="total()" />`,
})
class HostComponent {
    readonly items = signal<PendingInstallment[]>([]);
    readonly total = signal(0);
}

function setup(items: PendingInstallment[], total = 0) {
    TestBed.configureTestingModule({
        providers: [
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.items.set(items);
    fixture.componentInstance.total.set(total);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, text: () => el.textContent.replace(/\s+/g, " ") };
}

describe("InstallmentsListComponent", () => {
    it("una compra: descripción, avance, barra al 25 %, restante y mensualidad, próximo cargo y total", () => {
        const { el, text } = setup([LAPTOP], 150_000);
        expect(el.querySelectorAll("li")).toHaveLength(1);
        expect(text()).toContain("Laptop 12 MSI");
        expect(text()).toContain("3 de 12 mensualidades");
        const bar = el.querySelector("[role='progressbar']");
        expect(bar?.getAttribute("aria-valuenow")).toBe("25");
        expect(bar?.getAttribute("aria-label")).toBe("Laptop 12 MSI");
        expect(bar?.firstElementChild?.classList.contains("bg-success")).toBe(true);
        expect(text()).toContain("Restan $13,500.00 · $1,500.00 por mes");
        expect(text()).toContain("Próximo cargo 18 ene 2027 · $1,500.00");
        expect(text()).toContain("Próximas parcialidades: $1,500.00");
    });

    it("varias compras: una fila por compra con su propio porcentaje y la suma indicada", () => {
        const second: PendingInstallment = {
            ...LAPTOP,
            purchaseId: "p2",
            description: "Teléfono",
            totalInstallments: 6,
            paidInstallments: 4,
            monthlyPaymentInCents: 50_000,
            nextChargeAmountInCents: 50_000,
            remainingDebtInCents: 100_000,
            nextChargeDate: "2026-12-20",
        };
        const { el, text } = setup([LAPTOP, second], 200_000);
        const values = [...el.querySelectorAll("[role='progressbar']")].map((bar) => bar.getAttribute("aria-valuenow"));
        expect(values).toEqual(["25", "67"]);
        expect(text()).toContain("4 de 6 mensualidades");
        expect(text()).toContain("Próximo cargo 20 dic · $500.00");
        expect(text()).toContain("Próximas parcialidades: $2,000.00");
    });

    it("sin nextChargeDate omite la línea de próximo cargo", () => {
        const { text } = setup([{ ...LAPTOP, nextChargeDate: null }], 0);
        expect(text()).not.toContain("Próximo cargo");
        expect(text()).toContain("Restan $13,500.00");
    });

    it("vacío: texto propio y sin total", () => {
        const { el, text } = setup([]);
        expect(text()).toContain("No tienes compras a meses pendientes en esta tarjeta.");
        expect(el.querySelector("ul")).toBeNull();
        expect(text()).not.toContain("Próximas parcialidades:");
    });
});
