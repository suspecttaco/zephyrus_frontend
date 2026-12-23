import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { SettlementProgressComponent, type ProgressStep } from "./settlement-progress.component";

const STEPS: ProgressStep[] = [
    { id: "a", label: "Calculada", meta: "Hoy · Tú", state: "reached" },
    { id: "b", label: "Notificada", meta: "Hoy · Miembro ·30ad", state: "current" },
    { id: "c", label: "Pagada en revisión", meta: "Pendiente", state: "pending" },
    { id: "d", label: "Verificada", meta: "—", state: "unreached" },
    { id: "e", label: "Cancelada", meta: "—", state: "pending" },
];

@Component({
    imports: [SettlementProgressComponent],
    template: `<zx-settlement-progress label="Avance de la liquidación" [steps]="steps()" />`,
})
class HostComponent {
    readonly steps = signal<ProgressStep[]>(STEPS);
}

function render() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, items: () => [...el.querySelectorAll<HTMLElement>("[data-testid='step']")] };
}

describe("SettlementProgressComponent", () => {
    it("lista cinco pasos numerados con etiqueta y texto de apoyo", () => {
        const { el, items } = render();
        expect(query(el, "ol").getAttribute("aria-label")).toBe("Avance de la liquidación");
        expect(items().map((item) => item.dataset["state"])).toEqual([
            "reached",
            "current",
            "pending",
            "unreached",
            "pending",
        ]);
        expect(items().map((item) => query(item, "[data-testid='step-marker']").textContent.trim())).toEqual([
            "1",
            "2",
            "3",
            "4",
            "5",
        ]);
        expect(query(items()[1], "[data-testid='step-meta']").textContent.trim()).toBe("Hoy · Miembro ·30ad");
    });

    it("solo el actual lleva aria-current=step y todos un nombre accesible con el estado", () => {
        const { items } = render();
        expect(items().map((item) => item.getAttribute("aria-current"))).toEqual([null, "step", null, null, null]);
        expect(items()[0].getAttribute("aria-label")).toBe("Paso 1 de 5: Calculada, alcanzado. Hoy · Tú");
        expect(items()[3].getAttribute("aria-label")).toContain("no alcanzado");
    });

    it("el paso actual cambia de clases al avanzar el estado", () => {
        const { fixture, items } = render();
        expect(items()[1].classList.contains("border-primary")).toBe(true);
        fixture.componentInstance.steps.set(
            STEPS.map((step, index) => ({
                ...step,
                state: index <= 2 ? (index === 2 ? "current" : "reached") : "pending",
            })),
        );
        fixture.detectChanges();
        expect(items()[1].classList.contains("border-primary")).toBe(false);
        expect(items()[2].classList.contains("border-primary")).toBe(true);
        expect(items()[1].classList.contains("transition-colors")).toBe(true);
    });
});
