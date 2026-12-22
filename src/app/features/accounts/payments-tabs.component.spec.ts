import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query } from "@app/testing/dom";
import { PaymentsTabsComponent, type PaymentsTab } from "./payments-tabs.component";

function setup(active: PaymentsTab = "cortes", layout: "bar" | "responsive" = "bar") {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(PaymentsTabsComponent);
    fixture.componentRef.setInput("active", active);
    fixture.componentRef.setInput("layout", layout);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, bar: () => query(el, "[data-testid='payments-tabs-bar']") };
}

const press = (target: Element, key: string) => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
};

describe("PaymentsTabsComponent", () => {
    it("barra «Subsecciones de pagos» con dos pestañas y las clases de línea inferior del mockup", () => {
        const { el, bar } = setup();
        expect(bar().getAttribute("role")).toBe("tablist");
        expect(bar().getAttribute("aria-label")).toBe("Subsecciones de pagos");
        for (const name of ["flex", "items-center", "gap-gutter-xs", "border-b", "overflow-x-auto"]) {
            expect(bar().classList.contains(name), name).toBe(true);
        }
        const tabs = [...el.querySelectorAll("[role='tab']")];
        expect(tabs.map((tab) => tab.textContent.trim())).toEqual(["Cortes y pagos", "Pagos recurrentes"]);
        for (const name of [
            "border-b-2",
            "px-gutter-md",
            "py-gutter-sm",
            "whitespace-nowrap",
            "border-primary",
            "text-primary",
        ]) {
            expect(tabs[0]?.classList.contains(name), name).toBe(true);
        }
        for (const name of ["border-transparent", "text-on-surface-variant"]) {
            expect(tabs[1]?.classList.contains(name), name).toBe(true);
        }
    });

    it("cada pestaña navega a su ruta y la activa lleva aria-selected, aria-controls y tabindex 0", () => {
        const { el } = setup("recurrentes");
        const cutoffs = query(el, "#payments-tab-cortes");
        const recurring = query(el, "#payments-tab-recurrentes");
        expect(cutoffs.getAttribute("href")).toBe("/cortes");
        expect(recurring.getAttribute("href")).toBe("/pagos-recurrentes");
        expect(cutoffs.getAttribute("aria-selected")).toBe("false");
        expect(cutoffs.getAttribute("tabindex")).toBe("-1");
        expect(recurring.getAttribute("aria-selected")).toBe("true");
        expect(recurring.getAttribute("tabindex")).toBe("0");
        expect(recurring.getAttribute("aria-controls")).toBe("payments-panel");
    });

    it("con el diseño «bar» no pinta el control de dos columnas", () => {
        const { el } = setup();
        expect(el.querySelector("[data-testid='payments-tabs-segmented']")).toBeNull();
    });

    it("con el diseño «responsive» la barra se oculta bajo 768 px y el control rounded-lg de dos columnas solo se ve ahí", () => {
        const { el, bar } = setup("recurrentes", "responsive");
        expect(bar().classList.contains("max-md:hidden")).toBe(true);
        const segmented = query(el, "[data-testid='payments-tabs-segmented']");
        for (const name of ["grid", "grid-cols-2", "p-1", "rounded-lg", "md:hidden", "bg-surface-container"]) {
            expect(segmented.classList.contains(name), name).toBe(true);
        }
        expect(segmented.getAttribute("aria-label")).toBe("Subsecciones de pagos");
        const active = query(segmented, "#payments-segment-recurrentes");
        const inactive = query(segmented, "#payments-segment-cortes");
        for (const name of ["min-h-11", "rounded-md", "bg-surface", "shadow-sm", "font-semibold"]) {
            expect(active.classList.contains(name), name).toBe(true);
        }
        expect(inactive.classList.contains("text-on-surface-variant")).toBe(true);
        expect(inactive.classList.contains("shadow-sm")).toBe(false);
        expect(inactive.getAttribute("href")).toBe("/cortes");
    });

    it("las flechas mueven el foco entre las pestañas con vuelta y Inicio/Fin saltan a los extremos, sin navegar", () => {
        const { el } = setup("cortes");
        document.body.append(el);
        const first = query(el, "#payments-tab-cortes");
        const second = query(el, "#payments-tab-recurrentes");
        first.focus();
        press(first, "ArrowRight");
        expect(document.activeElement).toBe(second);
        press(first, "ArrowLeft");
        expect(document.activeElement).toBe(second);
        press(first, "End");
        expect(document.activeElement).toBe(second);
        press(first, "Home");
        expect(document.activeElement).toBe(first);
        press(first, "a");
        expect(document.activeElement).toBe(first);
        el.remove();
    });

    it("las flechas parten de la pestaña que tiene el foco, no de la activa", () => {
        const { el } = setup("cortes");
        document.body.append(el);
        const first = query(el, "#payments-tab-cortes");
        const second = query(el, "#payments-tab-recurrentes");
        second.focus();
        press(second, "ArrowRight");
        expect(document.activeElement).toBe(first);
        second.focus();
        press(second, "ArrowLeft");
        expect(document.activeElement).toBe(first);
        el.remove();
    });
});
