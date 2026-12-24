import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { TabsComponent, type TabOption } from "./tabs.component";

const OPTIONS: TabOption[] = [
    { value: "ciclo", label: "Ciclo", controls: "panel-ciclo" },
    { value: "pagos", label: "Pagos", controls: "panel-pagos" },
    { value: "otro", label: "Otro", controls: "panel-otro" },
];

@Component({
    imports: [TabsComponent],
    template: `
        <zx-tabs label="Vista de la tarjeta" idPrefix="vista" [options]="options()" [(value)]="value" />
        <div id="panel-ciclo" role="tabpanel" aria-labelledby="vista-ciclo"></div>
    `,
})
class HostComponent {
    readonly options = signal(OPTIONS);
    readonly value = signal("ciclo");
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const tabs = () => [...el.querySelectorAll<HTMLButtonElement>("[role='tab']")];
    return {
        fixture,
        host: fixture.componentInstance,
        el,
        tabs,
        selected: () => tabs().map((tab) => tab.getAttribute("aria-selected")),
        press: (key: string, target = document.activeElement as HTMLElement) => {
            target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
            fixture.detectChanges();
        },
    };
}

describe("TabsComponent", () => {
    it("es un tablist con nombre y una pestaña por opción con aria-selected y aria-controls", () => {
        const { el, tabs, selected } = setup();
        expect(query(el, "[role='tablist']").getAttribute("aria-label")).toBe("Vista de la tarjeta");
        expect(tabs().map((tab) => tab.textContent.trim())).toEqual(["Ciclo", "Pagos", "Otro"]);
        expect(selected()).toEqual(["true", "false", "false"]);
        expect(tabs().map((tab) => tab.getAttribute("aria-controls"))).toEqual([
            "panel-ciclo",
            "panel-pagos",
            "panel-otro",
        ]);
    });

    it("el id de cada pestaña enlaza con el aria-labelledby del panel", () => {
        const { el, tabs } = setup();
        expect(tabs()[0]?.id).toBe("vista-ciclo");
        expect(query(el, "#panel-ciclo").getAttribute("aria-labelledby")).toBe(tabs()[0]?.id);
    });

    it("solo la pestaña activa entra en el orden de tabulación", () => {
        const { fixture, host, tabs } = setup();
        expect(tabs().map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
        host.value.set("pagos");
        fixture.detectChanges();
        expect(tabs().map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);
    });

    it("clic selecciona y emite el valor", () => {
        const { fixture, host, tabs, selected } = setup();
        tabs()[1]?.click();
        fixture.detectChanges();
        expect(host.value()).toBe("pagos");
        expect(selected()).toEqual(["false", "true", "false"]);
    });

    it("las flechas son circulares, activan al enfocar y mueven el foco", () => {
        const { host, tabs, press } = setup();
        tabs()[0]?.focus();
        press("ArrowLeft");
        expect(host.value()).toBe("otro");
        expect(document.activeElement).toBe(tabs()[2]);
        press("ArrowRight");
        expect(host.value()).toBe("ciclo");
        expect(document.activeElement).toBe(tabs()[0]);
    });

    it("Inicio y Fin saltan a los extremos", () => {
        const { host, tabs, press } = setup();
        tabs()[0]?.focus();
        press("End");
        expect(host.value()).toBe("otro");
        press("Home");
        expect(host.value()).toBe("ciclo");
        expect(document.activeElement).toBe(tabs()[0]);
    });

    it("salta una pestaña deshabilitada", () => {
        const { fixture, host, tabs, press } = setup();
        host.options.set([OPTIONS[0], { ...OPTIONS[1], disabled: true }, OPTIONS[2]]);
        fixture.detectChanges();
        tabs()[0]?.focus();
        press("ArrowRight");
        expect(host.value()).toBe("otro");
        expect(tabs()[1]?.disabled).toBe(true);
    });

    it("la línea inferior marca la activa y pasa a la elegida", () => {
        const { fixture, host, el, tabs } = setup();
        expect(el.querySelector('[data-testid="tab-indicator"]')).toBeNull();
        expect(tabs()[0]?.classList).toContain("border-primary");
        host.value.set("otro");
        fixture.detectChanges();
        expect(tabs()[0]?.classList).toContain("border-transparent");
        expect(tabs()[2]?.classList).toContain("border-primary");
    });

    it("usa tokens de color y 44 px, sin colores fijos", () => {
        const { el, tabs } = setup();
        const classes = [query(el, "[role='tablist']"), ...tabs()].map((node) => node.className).join(" ");
        expect(classes).toContain("border-b-2");
        expect(classes).not.toMatch(/rounded|shadow|bg-surface/);
        expect(classes).toContain("text-primary");
        expect(classes).toContain("min-h-11");
        expect(classes).not.toMatch(/\b(?:bg|text|border)-(?:white|black|gray|slate|zinc|\[#)/);
        expect(el.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    });
});
