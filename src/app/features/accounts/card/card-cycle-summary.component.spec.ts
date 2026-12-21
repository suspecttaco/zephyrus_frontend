import { TestBed } from "@angular/core/testing";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { cycleView } from "../cutoffs/cutoff-fixtures";
import { CardCycleSummaryComponent } from "./card-cycle-summary.component";

function render(patch = {}) {
    TestBed.configureTestingModule({
        providers: [
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(CardCycleSummaryComponent);
    fixture.componentRef.setInput("view", cycleView(patch));
    const targets: (string | null)[] = [];
    fixture.componentInstance.navigate.subscribe((target) => targets.push(target));
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, targets };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("CardCycleSummaryComponent", () => {
    it("escribe el rango del ciclo completo en escritorio y con un solo año en móvil", () => {
        const { el } = render();
        const range = query(el, "#cycle-title");
        expect(range.querySelector(".max-md\\:hidden")?.textContent).toBe("15 nov 2026 – 14 dic 2026");
        expect(range.querySelector(".md\\:hidden")?.textContent).toBe("15 nov – 14 dic 2026");
    });

    it("muestra las cuatro cifras de los totales con sus importes", () => {
        const { el } = render();
        expect(spacedText(query(el, "[data-testid='total-charges']"))).toBe("$1,200.00");
        expect(spacedText(query(el, "[data-testid='total-projected']"))).toBe("$500.00");
        expect(spacedText(query(el, "[data-testid='total-cycle']"))).toBe("$1,700.00");
        expect(spacedText(query(el, "[data-testid='total-credits']"))).toBe("$500.00");
    });

    it("el total del ciclo dice cuánto falta por cargar en la variante móvil", () => {
        const { el } = render();
        expect(el.textContent).toContain("Por cargar: $500.00");
    });

    it("la insignia del ciclo vigente usa el tono principal", () => {
        const { el } = render();
        expect(query(el, "[data-testid='cycle-status']").className).toContain("text-primary");
    });

    it("anterior y siguiente emiten la fecha de corte vecina", () => {
        const { el, targets } = render();
        query(el, "[data-testid='previous-cycle']").click();
        query(el, "[data-testid='next-cycle']").click();
        expect(targets).toEqual(["2026-11-15", "2027-01-15"]);
    });

    it("sin ciclo vecino el botón queda aria-disabled y no emite", () => {
        const { el, targets } = render({ previous: null });
        const previous = query(el, "[data-testid='previous-cycle']");
        expect(previous.getAttribute("aria-disabled")).toBe("true");
        previous.click();
        expect(targets).toEqual([]);
    });
});
