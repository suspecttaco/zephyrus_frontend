import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query } from "@app/testing/dom";
import { SectionTabsComponent, type SectionTab } from "./section-tabs.component";

const ITEMS: SectionTab[] = [
    { key: "main", label: "Balances y plan", path: "/balances", queryParams: { estado: "activas" } },
    { key: "mine", label: "Mi parte", path: "/balances/mi-parte" },
];

@Component({
    imports: [SectionTabsComponent],
    template: `<zx-section-tabs
        [items]="items"
        [active]="active()"
        ariaLabel="Secciones"
        [shape]="shape()"
        idPrefix="demo-tab"
        panelId="demo-panel"
    />`,
})
class HostComponent {
    readonly items = ITEMS;
    readonly active = signal("main");
    readonly shape = signal<"pill" | "segmented">("pill");
}

function setup() {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const tab = (key: string) => query(el, `[data-testid='section-tab-${key}']`);
    const press = (key: string, from: HTMLElement) => {
        const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
        from.dispatchEvent(event);
        return event;
    };
    return { fixture, host: fixture.componentInstance, el, tab, press };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("SectionTabsComponent", () => {
    it("pinta una lista de pestañas con nombre, ids con prefijo y enlaces a sus rutas", () => {
        const { el, tab } = setup();
        const list = query(el, "[role='tablist']");
        expect(list.getAttribute("aria-label")).toBe("Secciones");
        expect(list.classList.contains("grid-cols-2")).toBe(true);
        expect(tab("main").id).toBe("demo-tab-main");
        expect(tab("mine").id).toBe("demo-tab-mine");
        expect(tab("mine").getAttribute("href")).toBe("/balances/mi-parte");
        expect(tab("main").getAttribute("aria-controls")).toBe("demo-panel");
        expect(tab("main").textContent.trim()).toBe("Balances y plan");
    });

    it("solo la activa está seleccionada, es la página actual, entra por Tab y lleva la superficie elevada", () => {
        const { host, fixture, tab } = setup();
        expect(tab("main").getAttribute("aria-selected")).toBe("true");
        expect(tab("main").getAttribute("aria-current")).toBe("page");
        expect(tab("main").getAttribute("tabindex")).toBe("0");
        expect(tab("main").classList.contains("bg-surface")).toBe(true);
        expect(tab("main").classList.contains("shadow-sm")).toBe(true);
        expect(tab("mine").getAttribute("aria-selected")).toBe("false");
        expect(tab("mine").getAttribute("aria-current")).toBeNull();
        expect(tab("mine").getAttribute("tabindex")).toBe("-1");
        expect(tab("mine").classList.contains("shadow-sm")).toBe(false);
        host.active.set("mine");
        fixture.detectChanges();
        expect(tab("mine").getAttribute("aria-selected")).toBe("true");
        expect(tab("main").getAttribute("tabindex")).toBe("-1");
    });

    it("las flechas mueven el foco en círculo sin activar y evitan el desplazamiento", () => {
        const { tab, press } = setup();
        tab("main").focus();
        const right = press("ArrowRight", tab("main"));
        expect(right.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(tab("mine"));
        press("ArrowRight", tab("mine"));
        expect(document.activeElement).toBe(tab("main"));
        press("ArrowLeft", tab("main"));
        expect(document.activeElement).toBe(tab("mine"));
        expect(tab("main").getAttribute("aria-selected")).toBe("true");
    });

    it("las flechas parten de la pestaña enfocada aunque no sea la activa", () => {
        const { tab, press } = setup();
        tab("mine").focus();
        press("ArrowRight", tab("mine"));
        expect(document.activeElement).toBe(tab("main"));
        tab("mine").focus();
        press("ArrowLeft", tab("mine"));
        expect(document.activeElement).toBe(tab("main"));
    });

    it("Inicio y Fin saltan a los extremos y otras teclas no se interceptan", () => {
        const { tab, press } = setup();
        tab("main").focus();
        press("End", tab("main"));
        expect(document.activeElement).toBe(tab("mine"));
        press("Home", tab("mine"));
        expect(document.activeElement).toBe(tab("main"));
        const other = press("a", tab("main"));
        expect(other.defaultPrevented).toBe(false);
        expect(document.activeElement).toBe(tab("main"));
    });

    it("mide 44 px en móvil y se compacta desde 768 px", () => {
        const { tab } = setup();
        for (const name of ["min-h-11", "md:min-h-0", "md:py-2", "text-label-md", "md:text-label-lg", "rounded-full"]) {
            expect(tab("main").classList.contains(name), name).toBe(true);
        }
    });

    it("la forma segmentada usa esquinas rounded-lg y pestañas rounded-md; la de píldora no", () => {
        const { fixture, host, el, tab } = setup();
        expect(tab("main").classList.contains("rounded-full")).toBe(true);
        host.shape.set("segmented");
        fixture.detectChanges();
        expect(query(el, "[role='tablist']").classList.contains("rounded-lg")).toBe(true);
        expect(tab("main").classList.contains("rounded-md")).toBe(true);
        expect(tab("main").classList.contains("rounded-full")).toBe(false);
        expect(tab("main").classList.contains("text-label-lg")).toBe(true);
        for (const name of ["min-h-11", "md:min-h-0", "md:py-2"]) {
            expect(tab("main").classList.contains(name), name).toBe(true);
        }
    });

    it("conserva los parámetros de consulta de cada pestaña en su enlace", () => {
        const { tab } = setup();
        expect(tab("main").getAttribute("href")).toBe("/balances?estado=activas");
        expect(tab("mine").getAttribute("href")).toBe("/balances/mi-parte");
    });
});
describe("SectionTabsComponent con tres pestañas", () => {
    it("F46: reparte tres columnas", () => {
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        const fixture = TestBed.createComponent(SectionTabsComponent);
        fixture.componentRef.setInput("items", [...ITEMS, { key: "third", label: "Otra", path: "/otra" }]);
        fixture.componentRef.setInput("active", "third");
        fixture.componentRef.setInput("ariaLabel", "Secciones");
        fixture.detectChanges();
        const list = query(fixture.nativeElement as HTMLElement, "[role='tablist']");
        expect(list.classList.contains("grid-cols-3")).toBe(true);
        expect(list.classList.contains("grid-cols-2")).toBe(false);
    });
});
