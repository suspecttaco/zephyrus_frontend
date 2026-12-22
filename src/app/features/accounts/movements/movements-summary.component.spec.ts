import { TestBed } from "@angular/core/testing";
import { query, spacedText } from "@app/testing/dom";
import { totals } from "./movement-fixtures";
import type { MovementTotals } from "./movement-model";
import { MovementsSummaryComponent } from "./movements-summary.component";

function setup(data: MovementTotals | null | undefined) {
    const fixture = TestBed.createComponent(MovementsSummaryComponent);
    fixture.componentRef.setInput("totals", data);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, metric: (id: string) => query(el, `[data-testid='total-${id}']`) };
}

describe("MovementsSummaryComponent", () => {
    it("tarjeta propia con las medidas del mockup y el nombre accesible «Resumen de movimientos»", () => {
        const { el } = setup(totals());
        const section = query(el, "section");
        expect(section.getAttribute("aria-label")).toBe("Resumen de movimientos");
        for (const name of [
            "grid",
            "grid-cols-2",
            "md:grid-cols-2",
            "lg:grid-cols-4",
            "md:gap-gutter-md",
            "md:p-gutter-lg",
            "rounded-lg",
            "items-stretch",
        ]) {
            expect(section.classList.contains(name), name).toBe(true);
        }
    });

    it("Ingresos en primary-container y las otras tres en surface-container-low con borde", () => {
        const { metric } = setup(totals());
        expect(metric("income").classList.contains("bg-primary-container")).toBe(true);
        for (const id of ["expense", "net", "transfer"]) {
            expect(metric(id).classList.contains("bg-surface-container-low"), id).toBe(true);
            expect(metric(id).classList.contains("border"), id).toBe(true);
        }
    });

    it("escritorio: etiqueta, importe y leyenda; el balance trae «Ingresos menos egresos» y signo +", () => {
        const { metric } = setup(totals({ incomeInCents: 4_880_000, incomeCount: 5 }));
        expect(spacedText(metric("income"))).toContain("Ingresos");
        expect(spacedText(metric("income"))).toContain("$48,800.00");
        expect(spacedText(metric("income"))).toContain("5 movimientos");
        expect(spacedText(metric("net"))).toContain("+$3,750.00");
        expect(spacedText(metric("net"))).toContain("Ingresos menos egresos");
        expect(spacedText(metric("expense"))).toContain("$1,250.00");
    });

    it("móvil: el recuento va entre paréntesis en la etiqueta (md:hidden), el importe en title-lg sin salto y las leyendas se ocultan", () => {
        const { metric } = setup(totals({ incomeCount: 5 }));
        const inline = query(metric("income"), "span.md\\:hidden");
        expect(inline.textContent.trim()).toBe("(5)");
        const value = query(metric("income"), "span.font-mono");
        for (const name of ["text-title-lg", "whitespace-nowrap", "md:text-headline-md", "tabular-nums"]) {
            expect(value.classList.contains(name), name).toBe(true);
        }
        const note = [...metric("income").querySelectorAll("span")].find((span) =>
            span.textContent.includes("5 movimientos"),
        );
        expect(note?.classList.contains("max-md:hidden")).toBe(true);
        expect(metric("net").querySelector("span.md\\:hidden")).toBeNull();
    });

    it("el importe resalta solo al cambiar", () => {
        const { fixture, el, metric } = setup(totals());
        const value = query(metric("expense"), "span.font-mono");
        expect(value.classList.contains("zx-value-flash")).toBe(false);
        fixture.componentRef.setInput("totals", totals({ expenseInCents: 999_900 }));
        fixture.detectChanges();
        expect(query(el, "[data-testid='total-expense'] span.font-mono").classList.contains("zx-value-flash")).toBe(
            true,
        );
    });

    it("sin totales no dibuja nada", () => {
        expect(setup(undefined).el.querySelector("section")).toBeNull();
        TestBed.resetTestingModule();
        expect(setup(null).el.querySelector("section")).toBeNull();
    });
});
