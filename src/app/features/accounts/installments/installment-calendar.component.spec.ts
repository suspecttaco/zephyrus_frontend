import { TestBed } from "@angular/core/testing";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { InstallmentCalendarComponent } from "./installment-calendar.component";
import { advancedPurchase, cancelledPurchase, purchase } from "./installment-fixtures";
import type { InstallmentPurchase } from "./installment-model";

function setup(current: InstallmentPurchase, cutOffDay: number | null = 15) {
    TestBed.configureTestingModule({
        providers: [
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(InstallmentCalendarComponent);
    fixture.componentRef.setInput("purchase", current);
    fixture.componentRef.setInput("cutOffDay", cutOffDay);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        rows: () => [...el.querySelectorAll("ol > li")] as HTMLElement[],
        text: (row: HTMLElement) => row.textContent.replace(/\s+/g, " ").trim(),
        toggle: () => queryButton(el, "section button"),
    };
}

describe("InstallmentCalendarComponent", () => {
    it("lista ordenada con una fila por mensualidad, insignia, importe y fecha con zxDate", () => {
        const { rows, text, el } = setup(advancedPurchase());
        expect(el.querySelector("ol")).not.toBeNull();
        expect(rows()).toHaveLength(6);
        expect(text(rows()[0])).toContain("Mensualidad 1 de 6");
        expect(text(rows()[0])).toContain("Cargada");
        expect(text(rows()[0])).not.toMatch(/\d{1,2} \w{3}/);
        expect(text(rows()[1])).toContain("Mensualidad 2 de 6");
        expect(text(rows()[1])).toContain("15 ene 2027");
        expect(text(rows()[1])).toContain("Próxima");
        expect(text(rows()[1])).toContain("$500.00");
        expect(text(rows()[2])).toContain("15 feb 2027");
        expect(text(rows()[2])).toContain("Por cargar");
        expect(text(rows()[2])).toContain("$400.00");
        expect(text(rows()[2])).toContain("con abono de $100.00");
        for (const index of [3, 4, 5]) {
            expect(text(rows()[index])).toContain("Adelantada");
        }
    });

    it("cada estado lleva su icono y la fila próxima se resalta", () => {
        const { rows } = setup(advancedPurchase());
        expect(rows().map((row) => row.dataset["state"])).toEqual([
            "charged",
            "next",
            "pending",
            "advanced",
            "advanced",
            "advanced",
        ]);
        expect(rows()[1]?.querySelector(".material-symbols-outlined")?.textContent).toBe("schedule");
        expect(rows()[1]?.classList.contains("bg-primary-container/20")).toBe(true);
        expect(rows()[0]?.classList.contains("bg-primary-container/20")).toBe(false);
    });

    it("la insignia de cada estado usa el color del diseño: Cargada verde, Próxima primaria, Por cargar neutra", () => {
        const { rows } = setup(advancedPurchase());
        const badge = (index: number) => query(rows()[index], "span.rounded-full");
        expect(badge(0).className).toContain("bg-success-container");
        expect(badge(0).textContent).toContain("check_circle");
        expect(badge(1).className).toContain("bg-primary/10");
        expect(badge(1).className).toContain("text-primary");
        expect(badge(2).className).toContain("bg-surface-container");
        expect(badge(2).textContent).toContain("calendar_today");
    });

    it("el título y la sugerencia de fechas van en una sección con borde y el título es un h2", () => {
        const { el } = setup(purchase());
        expect(query(el, "h2").textContent.trim()).toBe("Calendario de mensualidades");
        expect(query(el, "section").className).toContain("rounded-lg");
        expect(query(el, "section").className).toContain("overflow-hidden");
    });

    it("aclara las fechas según el corte, o según el día de la compra sin corte", () => {
        const withCutOff = setup(purchase());
        expect(withCutOff.el.textContent).toContain("Fechas previstas según el corte de la tarjeta");
        TestBed.resetTestingModule();
        const without = setup(purchase(), null);
        expect(without.el.textContent).toContain("Fechas previstas según el día de la compra");
    });

    it("una compra cancelada marca «Cancelada» y sin fecha", () => {
        const { rows, text } = setup(cancelledPurchase());
        expect(text(rows()[1])).toContain("Cancelada");
        expect(text(rows()[1])).not.toContain("2027");
    });

    it("activa sin próxima fecha muestra «Sin fecha programada»", () => {
        const { rows, text } = setup(purchase({ nextChargeDate: null }));
        expect(text(rows()[0])).toContain("Sin fecha programada");
    });

    it("las filas entran escalonadas con tope de 6 y transicionan color", () => {
        const { rows } = setup(purchase({ totalInstallments: 12, remainingInstallments: 12 }));
        expect(rows()[0]?.classList.contains("zx-item-in")).toBe(true);
        expect(rows()[0]?.classList.contains("transition-colors")).toBe(true);
        expect(rows()[3]?.style.getPropertyValue("--zx-index")).toBe("3");
        expect(rows()[11]?.style.getPropertyValue("--zx-index")).toBe("6");
    });

    it("con 12 o menos mensualidades no hay botón de ventana", () => {
        const { toggle } = setup(purchase({ totalInstallments: 12, remainingInstallments: 12 }));
        expect(() => toggle()).toThrow();
    });

    it("con más de 12 muestra una ventana de 12 y el botón alterna con aria-expanded y zx-pane", () => {
        const long = purchase({
            totalAmountInCents: 2_400_000,
            totalInstallments: 24,
            monthlyPaymentInCents: 100_000,
            remainingInstallments: 24,
            remainingDebtInCents: 2_400_000,
        });
        const { fixture, el, rows, toggle } = setup(long);
        expect(rows()).toHaveLength(12);
        expect(toggle().textContent).toContain("Ver las 24 mensualidades");
        expect(toggle().getAttribute("aria-expanded")).toBe("false");
        expect(el.querySelector(".zx-pane-in-forward")).toBeNull();
        toggle().click();
        fixture.detectChanges();
        expect(rows()).toHaveLength(24);
        expect(toggle().textContent).toContain("Ver menos");
        expect(toggle().getAttribute("aria-expanded")).toBe("true");
        expect(query(el, ".zx-pane").classList.contains("zx-pane-in-forward")).toBe(true);
    });
});
