import { TestBed } from "@angular/core/testing";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { summaryDto } from "./installment-fixtures";
import { toSummaryView, type InstallmentsSummaryView } from "./installments-summary";
import { InstallmentsSummaryComponent } from "./installments-summary.component";

function setup(view: InstallmentsSummaryView | null) {
    TestBed.configureTestingModule({
        providers: [
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(InstallmentsSummaryComponent);
    fixture.componentRef.setInput("summary", view);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, tile: (id: string) => query(el, `[data-testid='plans-${id}']`) };
}

describe("InstallmentsSummaryComponent", () => {
    it("sección con nombre «Resumen de compras a plazos» y las medidas del mockup", () => {
        const { el } = setup(toSummaryView(summaryDto()));
        const section = query(el, "section");
        expect(section.getAttribute("aria-label")).toBe("Resumen de compras a plazos");
        for (const name of [
            "grid",
            "grid-cols-1",
            "sm:grid-cols-2",
            "lg:grid-cols-4",
            "gap-gutter-md",
            "p-gutter-lg",
            "rounded-lg",
        ]) {
            expect(section.classList.contains(name), name).toBe(true);
        }
    });

    it("«Deuda a plazos total» en error con «En 2 tarjetas activas»", () => {
        const { tile } = setup(toSummaryView(summaryDto()));
        expect(spacedText(tile("debt"))).toBe("Deuda a plazos total $22,000.00 En 2 tarjetas activas");
        expect(query(tile("debt"), "span.font-mono").classList.contains("text-error")).toBe(true);
    });

    it("«Mensualidades del mes» usa los planes del mes de N83 («n planes este mes»), no los activos", () => {
        const { tile } = setup(toSummaryView(summaryDto({ monthPlans: 1, activePlans: 5, monthDueInCents: 50_000 })));
        expect(spacedText(tile("month"))).toBe("Mensualidades del mes $500.00 1 plan este mes");
    });

    it("«Próximo cargo» con fecha corta, pastilla de la tarjeta y «después …»", () => {
        const { tile } = setup(toSummaryView(summaryDto()));
        expect(spacedText(tile("next"))).toBe("Próximo cargo 20 dic Visa Oro $500.00 · después 29 dic ($1,500.00)");
        expect(query(tile("next"), "span.font-headline").classList.contains("text-headline-md")).toBe(true);
    });

    it("sin siguiente cargo solo muestra el importe del próximo; sin ninguno, «Sin próximo cargo»", () => {
        const only = setup(toSummaryView(summaryDto({ followingCharge: null })));
        expect(spacedText(only.tile("next"))).toContain("$500.00");
        expect(spacedText(only.tile("next"))).not.toContain("después");
        TestBed.resetTestingModule();
        const none = setup(toSummaryView(summaryDto({ nextCharge: null, followingCharge: null })));
        expect(spacedText(none.tile("next"))).toBe("Próximo cargo Sin próximo cargo");
    });

    it("«Avance acumulado» sobre primary-container con «2 de 22»", () => {
        const { tile } = setup(toSummaryView(summaryDto()));
        expect(spacedText(tile("progress"))).toBe("Avance acumulado 2 de 22 Mensualidades cubiertas");
        expect(tile("progress").classList.contains("bg-primary-container")).toBe(true);
    });

    it("sin resumen no dibuja nada", () => {
        expect(setup(null).el.querySelector("section")).toBeNull();
    });
});
