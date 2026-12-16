import { query } from "@app/testing/dom";
import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { StepperComponent, type StepperStep } from "./stepper.component";

const STEPS: StepperStep[] = [
    { id: "a", label: "Calculada", meta: "1 dic · Ana" },
    { id: "b", label: "Notificada" },
    { id: "c", label: "Pagada en revisión", meta: "3 dic · Mariana" },
    { id: "d", label: "Verificada" },
    { id: "e", label: "Cancelada", icon: "close", tone: "error" },
];

@Component({
    imports: [StepperComponent],
    template: `<zx-stepper
        label="Avance"
        [steps]="steps"
        [current]="current()"
        [reached]="reached()"
        [unreached]="unreached()"
    />`,
})
class HostComponent {
    readonly steps = STEPS;
    readonly current = signal("c");
    readonly reached = signal<ReadonlySet<string>>(new Set(["a", "b"]));
    readonly unreached = signal<ReadonlySet<string>>(new Set());
}

function mount() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        host: fixture.componentInstance,
        root,
        items: () => [...root.querySelectorAll<HTMLElement>("[data-testid='step']")],
    };
}

describe("StepperComponent", () => {
    it("es una lista con nombre, vertical por omisión y horizontal desde md", () => {
        const { root } = mount();
        const list = root.querySelector("ol") as HTMLElement;
        expect(list.getAttribute("aria-label")).toBe("Avance");
        expect(list.classList.contains("flex-col")).toBe(true);
        expect(list.classList.contains("md:flex-row")).toBe(true);
    });

    it("marca el paso actual con aria-current y solo ese", () => {
        const { items } = mount();
        expect(items().map((item) => item.getAttribute("aria-current"))).toEqual([null, null, "step", null, null]);
    });

    it("distingue alcanzado, actual y pendiente con etiquetas accesibles", () => {
        const { items } = mount();
        expect(items().map((item) => item.getAttribute("aria-label"))).toEqual([
            "Paso 1 de 5: Calculada, alcanzado. 1 dic · Ana",
            "Paso 2 de 5: Notificada, alcanzado",
            "Paso 3 de 5: Pagada en revisión, actual. 3 dic · Mariana",
            "Paso 4 de 5: Verificada, pendiente",
            "Paso 5 de 5: Cancelada, pendiente",
        ]);
        expect(items().map((item) => item.dataset["state"])).toEqual([
            "reached",
            "reached",
            "current",
            "pending",
            "pending",
        ]);
    });

    it("los alcanzados llevan una marca de verificación y los demás su número", () => {
        const { items } = mount();
        const marker = (index: number) =>
            items()[index].querySelector("[data-testid='step-marker']")?.textContent.trim();
        expect(marker(0)).toBe("check");
        expect(marker(1)).toBe("check");
        expect(marker(2)).toBe("3");
        expect(marker(3)).toBe("4");
    });

    it("muestra la fecha y el autor bajo la etiqueta solo donde existen", () => {
        const { items } = mount();
        expect(items()[0].textContent).toContain("1 dic · Ana");
        expect(items()[1].textContent).not.toContain("·");
    });

    it("un paso no alcanzado lleva su estado y su marca", () => {
        const { host, fixture, items } = mount();
        host.current.set("e");
        host.reached.set(new Set(["a", "b"]));
        host.unreached.set(new Set(["c", "d"]));
        fixture.detectChanges();
        expect(items().map((item) => item.dataset["state"])).toEqual([
            "reached",
            "reached",
            "unreached",
            "unreached",
            "current",
        ]);
        expect(items()[2].getAttribute("aria-label")).toBe(
            "Paso 3 de 5: Pagada en revisión, no alcanzado. 3 dic · Mariana",
        );
        expect(items()[2].querySelector("[data-testid='step-marker']")?.textContent.trim()).toBe("remove");
        expect(items()[4].querySelector("[data-testid='step-marker']")?.textContent.trim()).toBe("close");
    });

    it("el paso que avanza cambia de estado con transición de color y sin animar tamaños", () => {
        const { host, fixture, items } = mount();
        const marker = () => query(items()[3], "[data-testid='step-marker']");
        expect(marker().className).not.toContain("bg-primary ");
        host.reached.set(new Set(["a", "b", "c"]));
        host.current.set("d");
        fixture.detectChanges();
        expect(items()[3].getAttribute("aria-current")).toBe("step");
        expect(items()[2].dataset["state"]).toBe("reached");
        expect(marker().className).toContain("transition-colors");
        expect(marker().className).not.toMatch(/transition-(all|\[width|\[height)/);
        const connectors = [...items()[2].querySelectorAll("[data-testid='step-connector']")];
        expect(connectors[0].className).toContain("transition-colors");
    });

    it("el conector se llena solo entre pasos ya recorridos", () => {
        const { items } = mount();
        const fill = (index: number) =>
            items()[index].querySelector("[data-testid='step-connector']")?.className.includes("bg-primary");
        expect(fill(0)).toBe(true);
        expect(fill(1)).toBe(true);
        expect(fill(2)).toBe(false);
        expect(items()[4].querySelector("[data-testid='step-connector']")).toBeNull();
    });

    it("el marcador del paso con tono de error usa los colores de error", () => {
        const { host, fixture, items } = mount();
        host.current.set("e");
        fixture.detectChanges();
        expect(items()[4].querySelector("[data-testid='step-marker']")?.className).toContain("border-error");
    });
});
