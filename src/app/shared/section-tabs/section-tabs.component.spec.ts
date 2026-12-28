import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { NavigationEnd, provideRouter, Router } from "@angular/router";
import { filter } from "rxjs";
import { query } from "@app/testing/dom";
import { SectionTabsComponent, type SectionTab } from "./section-tabs.component";

const ITEMS: SectionTab[] = [
    { key: "main", label: "Balances y plan", path: "/balances", queryParams: { estado: "activas" } },
    { key: "mine", label: "Mi parte", path: "/balances/mi-parte" },
];

@Component({
    imports: [SectionTabsComponent],
    template: `<zx-section-tabs
        [items]="items()"
        [active]="active()"
        ariaLabel="Secciones"
        idPrefix="demo-tab"
        panelId="demo-panel"
    />`,
})
class HostComponent {
    readonly items = signal(ITEMS);
    readonly active = signal("main");
}

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "balances", children: [] },
                { path: "balances/mi-parte", children: [] },
            ]),
        ],
    });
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
        expect(list.classList.contains("border-b")).toBe(true);
        expect(tab("main").id).toBe("demo-tab-main");
        expect(tab("mine").id).toBe("demo-tab-mine");
        expect(tab("mine").getAttribute("href")).toBe("/balances/mi-parte");
        expect(tab("main").getAttribute("aria-controls")).toBe("demo-panel");
        expect(tab("main").textContent.trim()).toBe("Balances y plan");
    });

    it("solo la activa está seleccionada, es la página actual, entra por Tab y lleva la línea inferior", () => {
        const { host, fixture, tab } = setup();
        expect(tab("main").getAttribute("aria-selected")).toBe("true");
        expect(tab("main").getAttribute("aria-current")).toBe("page");
        expect(tab("main").getAttribute("tabindex")).toBe("0");
        expect(tab("main").classList.contains("border-primary")).toBe(true);
        expect(tab("main").classList.contains("text-primary")).toBe(true);
        expect(tab("mine").getAttribute("aria-selected")).toBe("false");
        expect(tab("mine").getAttribute("aria-current")).toBeNull();
        expect(tab("mine").getAttribute("tabindex")).toBe("-1");
        expect(tab("mine").classList.contains("border-transparent")).toBe(true);
        host.active.set("mine");
        fixture.detectChanges();
        expect(tab("mine").getAttribute("aria-selected")).toBe("true");
        expect(tab("main").getAttribute("tabindex")).toBe("-1");
    });

    it("las flechas cambian de pestaña en círculo, con el foco en la elegida", async () => {
        const { tab, press, fixture } = setup();
        const router = TestBed.inject(Router);
        tab("main").focus();
        const right = press("ArrowRight", tab("main"));
        expect(right.defaultPrevented).toBe(true);
        await fixture.whenStable();
        expect(router.url).toBe("/balances/mi-parte");
        expect(document.activeElement).toBe(tab("mine"));
        press("ArrowRight", tab("mine"));
        await fixture.whenStable();
        expect(router.url).toBe("/balances?estado=activas");
        press("ArrowLeft", tab("main"));
        await fixture.whenStable();
        expect(router.url).toBe("/balances/mi-parte");
    });

    it("recupera el foco si el contenedor se lo lleva al navegar", async () => {
        const { tab, press, fixture, el } = setup();
        const main = document.createElement("main");
        main.tabIndex = -1;
        el.append(main);
        const sub = TestBed.inject(Router)
            .events.pipe(filter((event) => event instanceof NavigationEnd))
            .subscribe(() => {
                main.focus();
            });
        tab("main").focus();
        press("End", tab("main"));
        await fixture.whenStable();
        await new Promise((resolve) => setTimeout(resolve, 20));
        sub.unsubscribe();
        expect(document.activeElement).toBe(tab("mine"));
    });

    it("sin destino distinto o con otra tecla no navega", async () => {
        const { tab, press, fixture } = setup();
        tab("main").focus();
        press("Home", tab("main"));
        const other = press("a", tab("main"));
        await fixture.whenStable();
        expect(other.defaultPrevented).toBe(false);
        expect(TestBed.inject(Router).url).toBe("/");
        expect(document.activeElement).toBe(tab("main"));
    });

    it("F46: subrayadas, 44 px en móvil y 36 desde 768 px, sin caja ni píldora", () => {
        const { el, tab } = setup();
        for (const name of ["border-b-2", "min-h-11", "md:min-h-9", "text-label-md", "md:text-label-lg"]) {
            expect(tab("main").classList.contains(name), name).toBe(true);
        }
        const classes = [query(el, "[role='tablist']"), tab("main"), tab("mine")].map((node) => node.className);
        expect(classes.join(" ")).not.toMatch(/rounded|shadow|bg-surface|grid/);
    });

    it("conserva los parámetros de consulta de cada pestaña en su enlace", () => {
        const { tab } = setup();
        expect(tab("main").getAttribute("href")).toBe("/balances?estado=activas");
        expect(tab("mine").getAttribute("href")).toBe("/balances/mi-parte");
    });
});
describe("SectionTabsComponent con tres pestañas", () => {
    it("F46: bajo 768 px reparten el ancho y pueden partir el texto", () => {
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        const fixture = TestBed.createComponent(SectionTabsComponent);
        fixture.componentRef.setInput("items", [...ITEMS, { key: "third", label: "Otra", path: "/otra" }]);
        fixture.componentRef.setInput("active", "third");
        fixture.componentRef.setInput("ariaLabel", "Secciones");
        fixture.detectChanges();
        const tab = query(fixture.nativeElement as HTMLElement, "[data-testid='section-tab-third']");
        expect(tab.classList.contains("flex-auto")).toBe(true);
        expect(tab.classList.contains("md:whitespace-nowrap")).toBe(true);
        expect(tab.classList.contains("whitespace-nowrap")).toBe(false);
    });
});

describe("SectionTabsComponent: contador", () => {
    it("la píldora queda fuera del nombre accesible y solo aparece con badge", () => {
        const { fixture, tab } = setup();
        expect(tab("main").getAttribute("aria-label")).toBeNull();
        expect(tab("main").querySelector("[data-testid='section-tab-badge']")).toBeNull();
        fixture.componentInstance.items.set([{ ...ITEMS[0], badge: "3", ariaLabel: "Balances y plan, 3 nuevos" }]);
        fixture.detectChanges();
        const badge = query(tab("main"), "[data-testid='section-tab-badge']");
        expect(badge.textContent.trim()).toBe("3");
        expect(badge.getAttribute("aria-hidden")).toBe("true");
        expect(tab("main").getAttribute("aria-label")).toBe("Balances y plan, 3 nuevos");
    });
});
