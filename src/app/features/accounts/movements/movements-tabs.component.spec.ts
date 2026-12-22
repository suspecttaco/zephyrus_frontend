import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { MovementsTabsComponent, type MovementsTab } from "./movements-tabs.component";

function setup(active: MovementsTab = "movimientos", movements: number | null = 19, plans: number | null = 2) {
    const fixture = TestBed.createComponent(MovementsTabsComponent);
    fixture.componentRef.setInput("active", active);
    fixture.componentRef.setInput("movements", movements);
    fixture.componentRef.setInput("plans", plans);
    const picked: MovementsTab[] = [];
    fixture.componentInstance.selected.subscribe((tab) => picked.push(tab));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, picked, bar: () => query(el, "[role='tablist']") };
}

const press = (el: HTMLElement, key: string) => {
    query(el, "[role='tab'][aria-selected='true']").dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
};

describe("MovementsTabsComponent", () => {
    it("barra con el nombre del mockup, dos pestañas con su recuento y las clases de línea inferior", () => {
        const { el, bar } = setup();
        expect(bar().getAttribute("aria-label")).toBe("Vistas unificadas de movimientos y compras a plazos");
        for (const name of ["border-b", "pt-gutter-xs", "overflow-x-auto"]) {
            expect(bar().classList.contains(name), name).toBe(true);
        }
        const tabs = [...el.querySelectorAll("[role='tab']")];
        expect(tabs.map((tab) => tab.textContent.trim())).toEqual(["Movimientos (19)", "Compras a plazos (2)"]);
        for (const name of ["border-primary", "text-primary", "px-gutter-md", "py-gutter-sm", "border-b-2"]) {
            expect(tabs[0]?.classList.contains(name), name).toBe(true);
        }
        for (const name of ["border-transparent", "text-on-surface-variant"]) {
            expect(tabs[1]?.classList.contains(name), name).toBe(true);
        }
    });

    it("aria-selected, aria-controls y tabindex rotativo", () => {
        const { el } = setup("plazos");
        const first = query(el, "#tab-movimientos");
        const second = query(el, "#tab-plazos");
        expect(first.getAttribute("aria-selected")).toBe("false");
        expect(first.getAttribute("tabindex")).toBe("-1");
        expect(first.getAttribute("aria-controls")).toBe("panel-movimientos");
        expect(second.getAttribute("aria-selected")).toBe("true");
        expect(second.getAttribute("tabindex")).toBe("0");
        expect(second.getAttribute("aria-controls")).toBe("panel-plazos");
    });

    it("sin recuentos las etiquetas van sin número", () => {
        const { el } = setup("movimientos", null, null);
        expect([...el.querySelectorAll("[role='tab']")].map((tab) => tab.textContent.trim())).toEqual([
            "Movimientos",
            "Compras a plazos",
        ]);
    });

    it("clic en la otra pestaña la emite; clic en la activa no", () => {
        const { el, picked } = setup();
        query(el, "#tab-movimientos").click();
        expect(picked).toEqual([]);
        query(el, "#tab-plazos").click();
        expect(picked).toEqual(["plazos"]);
    });

    it("flechas rotan, Inicio y Fin saltan a los extremos y otras teclas no hacen nada", () => {
        const { el, picked } = setup("movimientos");
        press(el, "ArrowRight");
        press(el, "ArrowLeft");
        press(el, "End");
        press(el, "Home");
        press(el, "a");
        expect(picked).toEqual(["plazos", "plazos", "plazos", "movimientos"]);
    });
});
