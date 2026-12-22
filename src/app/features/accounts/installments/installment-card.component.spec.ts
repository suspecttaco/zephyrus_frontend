import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { ConfirmDialogService, NOW, TIME_ZONE } from "@app/shared";
import { query } from "@app/testing/dom";
import { InstallmentCardComponent } from "./installment-card.component";
import { advancedPurchase, cancelledPurchase, purchase, PURCHASE_ID, settledPurchase } from "./installment-fixtures";
import type { InstallmentPurchase } from "./installment-model";

function setup(current: InstallmentPurchase, canWrite = true) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: ConfirmDialogService, useValue: { confirm: vi.fn() } },
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(InstallmentCardComponent);
    fixture.componentRef.setInput("purchase", current);
    fixture.componentRef.setInput("cardName", "Oro");
    fixture.componentRef.setInput("canWrite", canWrite);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, text: () => el.textContent.replace(/\s+/g, " ") };
}

describe("InstallmentCardComponent", () => {
    it("una compra activa: título, estado, mensualidades, cubiertas, deuda restante y total", () => {
        const { el, text } = setup(advancedPurchase());
        expect(query(el, "h3").textContent.trim()).toBe("Refrigerador");
        expect(el.querySelector("article")).not.toBeNull();
        expect(text()).toContain("Activa");
        expect(text()).toContain("6 mensualidades de $500.00");
        expect(text()).toContain("Cubiertas 4 de 6");
        expect(text()).toContain("$900.00");
        expect(text()).toContain("de $3,000.00");
        expect(text()).toContain("Cargadas 1 · Adelantadas 3");
        expect(text()).toContain("Abono de $100.00 en la última mensualidad");
        expect(text()).toContain("Próximo cargo: 15 ene 2027 · $500.00");
    });

    it("la barra de progreso lleva nombre accesible, valuetext y el porcentaje por dinero cubierto", () => {
        const { el } = setup(advancedPurchase());
        const bar = query(el, "[role='progressbar']");
        expect(bar.getAttribute("aria-label")).toBe("Progreso de Refrigerador");
        expect(bar.getAttribute("aria-valuetext")).toBe("4 de 6 mensualidades");
        expect(bar.getAttribute("aria-valuenow")).toBe("70");
        expect(bar.firstElementChild?.classList.contains("bg-success")).toBe(true);
    });

    it("un plan sin adelantos ni abono omite esas líneas", () => {
        const { text } = setup(purchase());
        expect(text()).toContain("Cubiertas 0 de 6");
        expect(text()).not.toContain("Adelantadas");
        expect(text()).not.toContain("Abono de");
    });

    it.each([
        ["CYCLE_CHARGED", "La mensualidad de este ciclo ya está cargada."],
        ["CHARGED_FOR_CLOSING_CYCLE", "Hoy es día de corte y ya se cargó una mensualidad del ciclo que cierra hoy."],
    ] as const)("reenvía el motivo %s a las acciones", (reason, legend) => {
        const { fixture, el } = setup(purchase({ paidInstallments: 1, nextChargeDate: "2027-02-18" }));
        expect(el.querySelector("[data-testid='cycle-legend']")).toBeNull();
        fixture.componentRef.setInput("cycleConflict", reason);
        fixture.detectChanges();
        expect(query(el, "[data-testid='cycle-legend']").textContent).toContain(legend);
        expect(query(el, "[data-testid='pay']").getAttribute("aria-disabled")).toBe("true");
    });

    it("«Ver detalle» enlaza a /tarjetas/:id con el nombre de la compra en un sufijo oculto", () => {
        const { el } = setup(purchase());
        const link = query(el, "a[href]");
        expect(link.getAttribute("href")).toBe(`/tarjetas/${PURCHASE_ID}`);
        expect(link.textContent.replace(/\s+/g, " ")).toContain("Ver detalle de Refrigerador");
        expect(link.querySelector(".sr-only")?.textContent).toBe(" de Refrigerador");
    });

    it("liquidada y cancelada: insignia propia, sin próximo cargo ni acciones", () => {
        const settled = setup(settledPurchase());
        expect(settled.text()).toContain("Liquidada");
        expect(settled.text()).not.toContain("Próximo cargo");
        expect(settled.el.querySelectorAll("button")).toHaveLength(0);
        expect(settled.el.querySelector("[role='progressbar']")?.getAttribute("aria-valuenow")).toBe("100");
        TestBed.resetTestingModule();
        const cancelled = setup(cancelledPurchase());
        expect(cancelled.text()).toContain("Cancelada");
        expect(cancelled.text()).not.toContain("Próximo cargo");
        expect(cancelled.el.querySelectorAll("button")).toHaveLength(0);
        expect(cancelled.el.querySelector("[role='progressbar']")?.getAttribute("aria-valuenow")).toBe("70");
    });

    it("las acciones aparecen solo en compras activas y con permiso", () => {
        expect(setup(purchase()).el.querySelectorAll("button")).toHaveLength(3);
        TestBed.resetTestingModule();
        expect(setup(purchase(), false).el.querySelectorAll("button")).toHaveLength(0);
    });

    it("la deuda restante resalta solo al cambiar y la barra anima su ancho", () => {
        const { fixture, el } = setup(purchase());
        const figure = query(el, "span.font-mono");
        expect(figure.classList.contains("zx-value-flash")).toBe(false);
        fixture.componentRef.setInput("purchase", purchase({ paidInstallments: 1, remainingDebtInCents: 250_000 }));
        fixture.detectChanges();
        expect(figure.classList.contains("zx-value-flash")).toBe(true);
        expect(figure.textContent.trim()).toBe("$2,500.00");
        expect(query(el, "zx-progress-bar > div").classList.contains("transition-[width]")).toBe(true);
    });
});

describe("InstallmentCardComponent: lista de todas las tarjetas", () => {
    it("con `accountName` dibuja la pastilla con el nombre de la tarjeta junto al título", () => {
        const { fixture, el } = setup(purchase());
        expect(el.querySelector("[data-testid='card-pill']")).toBeNull();
        fixture.componentRef.setInput("accountName", "Mastercard Azul");
        fixture.detectChanges();
        const pill = query(el, "[data-testid='card-pill']");
        expect(pill.textContent.replace(/\s+/g, " ").trim()).toBe("credit_card Mastercard Azul");
        expect(pill.className).toContain("rounded-full");
        expect(pill.closest("div")?.querySelector("h3")?.textContent.trim()).toBe("Refrigerador");
    });

    it("calca el cuerpo del mockup: importe mono de 22 px, barra y fila inferior con «Ver detalle» y tres píldoras", () => {
        const { el, text } = setup(purchase());
        expect(query(el, "span.font-mono").className).toContain("text-headline-md");
        expect(text()).toContain("Deuda restante");
        const footer = query(el, "[data-testid='view-detail']").closest("div") as HTMLElement;
        expect(footer.className).toContain("border-t");
        expect(footer.className).toContain("pt-gutter-md");
        const buttons = [...footer.querySelectorAll("button")];
        expect(buttons.map((button) => button.textContent.replace(/\s+/g, " ").trim())).toEqual([
            expect.stringContaining("Pagar mensualidad"),
            expect.stringContaining("Adelantar"),
            expect.stringContaining("Cancelar plan"),
        ]);
        expect(buttons.every((button) => button.className.includes("rounded-full"))).toBe(true);
        expect(query(footer, "zx-installment-actions [class*='flex-wrap']").className).not.toContain("flex-col");
    });
});
