import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { DashboardSegmentedComponent } from "./dashboard-segmented.component";

const OPTIONS = [
    { value: "7", label: "7 días" },
    { value: "30", label: "30 días" },
    { value: "90", label: "90 días" },
];

function setup(value = "30") {
    const fixture = TestBed.createComponent(DashboardSegmentedComponent);
    fixture.componentRef.setInput("label", "Horizonte de agenda");
    fixture.componentRef.setInput("options", OPTIONS);
    fixture.componentRef.setInput("value", value);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, buttons: () => [...el.querySelectorAll("button")] };
}

describe("DashboardSegmentedComponent", () => {
    it("es una píldora segmentada con grupo etiquetado y la opción activa rellena", () => {
        const v = setup();
        const group = query(v.el, "[role='group']");
        expect(group.getAttribute("aria-label")).toBe("Horizonte de agenda");
        expect(group.className).toContain("rounded-full");
        expect(v.buttons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
        expect(v.buttons()[1].className).toContain("bg-primary");
        expect(v.buttons()[0].className).not.toContain("bg-primary");
        expect(v.buttons().every((b) => b.classList.contains("min-h-11"))).toBe(true);
    });

    it("pulsar una opción cambia el valor y solo la activa entra en el orden de tabulación", () => {
        const v = setup();
        v.buttons()[2].click();
        v.fixture.detectChanges();
        expect(v.fixture.componentInstance.value()).toBe("90");
        expect(v.buttons().map((b) => b.tabIndex)).toEqual([-1, -1, 0]);
    });

    it("las flechas mueven el foco con vuelta al extremo", () => {
        const v = setup("90");
        document.body.append(v.el);
        v.buttons()[2].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        expect(document.activeElement).toBe(v.buttons()[0]);
        v.buttons()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
        expect(document.activeElement).toBe(v.buttons()[2]);
        v.el.remove();
    });
});
