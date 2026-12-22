import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { query, required, spacedText } from "@app/testing/dom";
import { NAV_ITEMS, SHELL_NAV_ITEMS, visibleNavItems } from "./nav-items";
import { TopNavComponent } from "./top-nav.component";

@Component({ imports: [TopNavComponent], template: `<zx-top-nav [items]="items()" />` })
class HostComponent {
    readonly items = signal(visibleNavItems(SHELL_NAV_ITEMS, "MEMBER"));
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function setup(url = "/") {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                ...NAV_ITEMS.map((item) => ({ path: item.path, children: [] })),
                { path: "movimientos/nuevo", children: [] },
            ]),
        ],
    });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const app = TestBed.inject(ApplicationRef);
    const flush = async () => {
        app.tick();
        await wait(0);
        app.tick();
    };
    await flush();
    const root = fixture.nativeElement as HTMLElement;
    const trigger = (name: string) =>
        required(
            [...root.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent.includes(name)),
            name,
        );
    return { fixture, host: fixture.componentInstance, root, flush, trigger };
}

const panel = () => document.querySelector<HTMLElement>("[data-popover-panel]");
const panelLinks = () => [...(panel()?.querySelectorAll("a") ?? [])].map((a) => spacedText(a));
const key = (target: Element, name: string) => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
};

describe("TopNavComponent", () => {
    afterEach(() => {
        document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
            node.replaceChildren();
        });
        document.body.replaceChildren();
    });

    it("es un único nav «Navegación principal» con Inicio, Cuentas, Movimientos, Pagos, Hogar y Contactos en ese orden", async () => {
        const { root } = await setup();
        expect(root.querySelectorAll("nav")).toHaveLength(1);
        expect(query(root, "nav").getAttribute("aria-label")).toBe("Navegación principal");
        const entries = [...root.querySelectorAll("nav > ul > li")].map((li) =>
            li.textContent.replace(/expand_more/, "").trim(),
        );
        expect(entries).toEqual(["Inicio", "Cuentas", "Movimientos", "Pagos", "Hogar", "Contactos"]);
        expect(root.querySelector("a[href='/personas']")?.textContent.trim()).toBe("Contactos");
    });

    it("el destino de la URL lleva aria-current=page y la píldora activa; los demás no", async () => {
        const { root } = await setup("/cuentas");
        const current = root.querySelectorAll("a[aria-current='page']");
        expect(current).toHaveLength(1);
        expect(query(root, "a[aria-current='page']").textContent.trim()).toBe("Cuentas");
        expect(query(root, "a[aria-current='page']").className).toContain("bg-surface-container");
        expect(root.querySelector("a[href='/']")?.getAttribute("aria-current")).toBeNull();
    });

    it("/movimientos/nuevo no activa «Movimientos» y /inversiones activa el menú Hogar", async () => {
        const first = await setup("/movimientos/nuevo");
        expect(first.root.querySelector("a[aria-current='page']")).toBeNull();
        TestBed.resetTestingModule();
        const second = await setup("/inversiones");
        expect(second.trigger("Hogar").getAttribute("aria-current")).toBe("true");
        expect(second.trigger("Pagos").getAttribute("aria-current")).toBeNull();
    });

    it("«Pagos» y «Hogar» son botones con aria-haspopup y aria-expanded", async () => {
        const { trigger, flush } = await setup();
        for (const name of ["Pagos", "Hogar"]) {
            expect(trigger(name).tagName).toBe("BUTTON");
            expect(trigger(name).getAttribute("aria-haspopup")).toBe("dialog");
            expect(trigger(name).getAttribute("aria-expanded")).toBe("false");
        }
        trigger("Pagos").click();
        await flush();
        expect(trigger("Pagos").getAttribute("aria-expanded")).toBe("true");
    });

    it("Pagos lista Cortes y pagos y Pagos recurrentes y enfoca la primera entrada", async () => {
        const { trigger, flush } = await setup();
        trigger("Pagos").click();
        await flush();
        expect(panelLinks()).toEqual(["Cortes y pagos", "Pagos recurrentes"]);
        expect(spacedText(required(document.activeElement))).toBe("Cortes y pagos");
        expect(panel()?.getAttribute("aria-label")).toBe("Menú Pagos");
    });

    it("Hogar lista sus seis entradas y, tras el separador «Seguimiento», las seis de seguimiento; todas de al menos 44 px", async () => {
        const { trigger, flush } = await setup();
        trigger("Hogar").click();
        await flush();
        expect(panelLinks()).toEqual([
            "Grupo familiar",
            "Gastos del grupo",
            "Balances",
            "Liquidaciones",
            "Deudas del hogar",
            "Listas compartidas",
            "Préstamos",
            "Inversiones",
            "Presupuestos",
            "Reportes",
            "Categorías",
            "Actividad",
        ]);
        expect(panel()?.textContent).toContain("Seguimiento");
        for (const link of panel()?.querySelectorAll("a") ?? []) {
            expect(link.classList.contains("min-h-11")).toBe(true);
        }
    });

    it("Escape cierra el menú y devuelve el foco al disparador", async () => {
        const { trigger, flush } = await setup();
        trigger("Pagos").click();
        await flush();
        key(required(document.activeElement), "Escape");
        await flush();
        await wait(250);
        expect(trigger("Pagos").getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(trigger("Pagos"));
    });

    it("las flechas recorren las entradas con vuelta y Home/End saltan a los extremos", async () => {
        const { trigger, flush } = await setup();
        trigger("Pagos").click();
        await flush();
        const active = () => spacedText(required(document.activeElement));
        key(required(document.activeElement), "ArrowDown");
        expect(active()).toBe("Pagos recurrentes");
        key(required(document.activeElement), "ArrowDown");
        expect(active()).toBe("Cortes y pagos");
        key(required(document.activeElement), "ArrowUp");
        expect(active()).toBe("Pagos recurrentes");
        key(required(document.activeElement), "Home");
        expect(active()).toBe("Cortes y pagos");
        key(required(document.activeElement), "End");
        expect(active()).toBe("Pagos recurrentes");
    });

    it("abrir un menú cierra el otro y activar una entrada navega y cierra", async () => {
        const { trigger, flush } = await setup();
        trigger("Pagos").click();
        await flush();
        trigger("Hogar").click();
        await flush();
        expect(trigger("Pagos").getAttribute("aria-expanded")).toBe("false");
        expect(trigger("Hogar").getAttribute("aria-expanded")).toBe("true");
        document.querySelector<HTMLAnchorElement>("[aria-label='Menú Hogar'] a[href='/balances']")?.click();
        await flush();
        await wait(50);
        expect(TestBed.inject(Router).url).toBe("/balances");
        expect(trigger("Hogar").getAttribute("aria-expanded")).toBe("false");
        expect(trigger("Hogar").getAttribute("aria-current")).toBe("true");
    });

    it("la entrada hija activa lleva aria-current=page dentro del menú", async () => {
        const { trigger, flush } = await setup("/cortes");
        trigger("Pagos").click();
        await flush();
        const current = panel()?.querySelectorAll("a[aria-current='page']");
        expect(current).toHaveLength(1);
        expect(spacedText(required(current?.[0]))).toBe("Cortes y pagos");
    });

    it("sin las rutas de un menú no pinta su disparador", async () => {
        const { host, fixture, root } = await setup();
        host.items.set(host.items().filter((item) => item.zone !== "pagos"));
        fixture.detectChanges();
        expect(
            [...root.querySelectorAll("button")].map((b) => b.textContent.trim().replace("expand_more", "").trim()),
        ).toEqual(["Hogar"]);
        expect(query(root, "nav")).not.toBeNull();
    });
});
