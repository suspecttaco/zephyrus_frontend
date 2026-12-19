import { TestBed } from "@angular/core/testing";
import { query, spacedText } from "@app/testing/dom";
import { totals } from "./movement-fixtures";
import type { MovementTotals } from "./movement-model";
import { MovementTotalsComponent } from "./movement-totals.component";

function setup(
    data: MovementTotals | null | undefined,
    period: "filter" | "month" = "filter",
    density: "default" | "compact" = "default",
) {
    const fixture = TestBed.createComponent(MovementTotalsComponent);
    fixture.componentRef.setInput("totals", data);
    fixture.componentRef.setInput("period", period);
    fixture.componentRef.setInput("density", density);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const metric = (id: string) => query(el, `[data-testid='total-${id}']`);
    return {
        fixture,
        el,
        metric,
        text: (id: string) => spacedText(metric(id)),
        update(next: MovementTotals) {
            fixture.componentRef.setInput("totals", next);
            fixture.detectChanges();
        },
    };
}

describe("MovementTotalsComponent", () => {
    it("muestra cuatro métricas con importes y conteos", () => {
        const v = setup(totals());
        expect(v.text("income")).toBe("Ingresos $5,000.00 1 movimiento");
        expect(v.text("expense")).toBe("Egresos $1,250.00 2 movimientos");
        expect(v.text("net")).toBe("Balance +$3,750.00");
        expect(v.text("transfer")).toBe("Transferencias $10.00 1 movimiento");
        expect(query(v.el, "section").getAttribute("aria-label")).toBe("Totales del filtro");
    });

    it("la densidad predeterminada conserva los recuadros con borde y la compacta usa una tira sin recuadros altos", () => {
        const regular = setup(totals());
        expect(regular.metric("income").className).toContain("border");
        expect(regular.metric("income").className).toContain("p-gutter-md");
        TestBed.resetTestingModule();
        const compact = setup(totals(), "month", "compact");
        expect(compact.metric("income").className).toContain("py-gutter-xs");
        expect(compact.metric("income").className).not.toContain("p-gutter-md");
        expect(compact.text("income")).toBe("Ingresos del mes $5,000.00 1 movimiento");
        expect(compact.text("net")).toContain("+$3,750.00");
    });

    it("el balance negativo lleva signo y no solo color", () => {
        const v = setup(totals({ netInCents: -20_000 }));
        expect(v.text("net")).toBe("Balance -$200.00");
    });

    it("con el periodo «month» usa las etiquetas del mes", () => {
        const v = setup(totals(), "month");
        expect(v.text("income")).toContain("Ingresos del mes");
        expect(v.text("expense")).toContain("Egresos del mes");
        expect(v.text("net")).toContain("Balance del mes");
        expect(v.text("transfer")).toContain("Transferencias");
        expect(query(v.el, "section").getAttribute("aria-label")).toBe("Totales del mes");
    });

    it("sin totales no pinta nada ni falla", () => {
        expect(setup(undefined).el.querySelector("section")).toBeNull();
        TestBed.resetTestingModule();
        expect(setup(null).el.querySelector("section")).toBeNull();
    });

    it("las cifras resaltan solo cuando cambian, no en la primera carga", () => {
        const v = setup(totals());
        const income = query(v.metric("income"), "span.font-headline");
        expect(income.classList.contains("zx-value-flash")).toBe(false);
        v.update(totals({ incomeInCents: 600_000 }));
        expect(income.classList.contains("zx-value-flash")).toBe(true);
        expect(query(v.metric("expense"), "span.font-headline").classList.contains("zx-value-flash")).toBe(false);
    });
});
