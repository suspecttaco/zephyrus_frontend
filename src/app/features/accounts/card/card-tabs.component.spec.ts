import { TestBed } from "@angular/core/testing";
import { CardTabsComponent } from "./card-tabs.component";

const OPTIONS = [
    { value: "ciclo", label: "Ciclo y movimientos" },
    { value: "plazos", label: "Compras a plazos (2)" },
    { value: "pagos", label: "Historial de pagos" },
];

function render(value = "ciclo") {
    const fixture = TestBed.createComponent(CardTabsComponent);
    fixture.componentRef.setInput("options", OPTIONS);
    fixture.componentRef.setInput("value", value);
    fixture.componentRef.setInput("label", "Vistas de la tarjeta");
    const changes: string[] = [];
    fixture.componentInstance.valueChange.subscribe((next) => changes.push(next));
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const tabs = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>("[role='tab']")];
    return { fixture, tabs, changes };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("CardTabsComponent", () => {
    it("es un tablist con la pestaña activa seleccionada y tabindex itinerante", () => {
        const { fixture, tabs } = render("plazos");
        const list = (fixture.nativeElement as HTMLElement).querySelector("[role='tablist']");
        expect(list?.getAttribute("aria-label")).toBe("Vistas de la tarjeta");
        expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
        expect(tabs.map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);
        expect(tabs.map((tab) => tab.id)).toEqual(["card-tab-ciclo", "card-tab-plazos", "card-tab-pagos"]);
    });

    it("el clic emite el valor de la pestaña", () => {
        const { tabs, changes } = render();
        tabs[2]?.click();
        expect(changes).toEqual(["pagos"]);
    });

    it.each([
        ["ArrowRight", 0, "plazos"],
        ["ArrowLeft", 0, "pagos"],
        ["End", 0, "pagos"],
        ["Home", 2, "ciclo"],
    ])("%s desde la pestaña %s emite %s y mueve el foco", (key, from, expected) => {
        const { tabs, changes } = render();
        tabs[from]?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
        expect(changes).toEqual([expected]);
        expect(document.activeElement).toBe(tabs.find((tab) => tab.id === `card-tab-${expected}`));
    });
});
