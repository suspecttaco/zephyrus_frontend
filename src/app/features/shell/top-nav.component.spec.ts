import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { query, required } from "@app/testing/dom";
import { NAV_ITEMS, SHELL_NAV_ITEMS, visibleNavItems } from "./nav-items";
import { TopNavComponent } from "./top-nav.component";

@Component({ imports: [TopNavComponent], template: `<zx-top-nav [items]="items()" />` })
class HostComponent {
    readonly items = signal(visibleNavItems(SHELL_NAV_ITEMS, "MEMBER"));
}

async function setup(url = "/") {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                ...NAV_ITEMS.map((item) => ({ path: item.path, children: [] })),
                { path: "movimientos/nuevo", children: [] },
                { path: "grupo/abc", children: [] },
                { path: "pagos-recurrentes/abc", children: [] },
            ]),
        ],
    });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
    const root = fixture.nativeElement as HTMLElement;
    const link = (name: string) =>
        required(
            [...root.querySelectorAll("a")].find((a) => a.textContent.trim() === name),
            name,
        );
    return { fixture, host: fixture.componentInstance, root, link };
}

describe("TopNavComponent", () => {
    afterEach(() => {
        document.body.replaceChildren();
    });

    it("es un único nav «Navegación principal» con Inicio, Cuentas, Movimientos, Pagos, Hogar y Contactos en ese orden", async () => {
        const { root } = await setup();
        expect(root.querySelectorAll("nav")).toHaveLength(1);
        expect(query(root, "nav").getAttribute("aria-label")).toBe("Navegación principal");
        const entries = [...root.querySelectorAll("nav > ul > li")].map((li) => li.textContent.trim());
        expect(entries).toEqual(["Inicio", "Cuentas", "Movimientos", "Pagos", "Hogar", "Contactos"]);
        expect(root.querySelector("a[href='/personas']")?.textContent.trim()).toBe("Contactos");
    });

    it("«Pagos» y «Hogar» son enlaces simples a /cortes y /grupo: sin botones, menús ni disparadores", async () => {
        const { root, link } = await setup();
        expect(link("Pagos").getAttribute("href")).toBe("/cortes");
        expect(link("Hogar").getAttribute("href")).toBe("/grupo");
        expect(root.querySelectorAll("button")).toHaveLength(0);
        expect(root.querySelector("[data-menu-trigger], [aria-haspopup], [role='menu']")).toBeNull();
        expect(root.querySelector("zx-nav-menu")).toBeNull();
    });

    it("el destino de la URL lleva aria-current=page y la píldora activa; los demás no", async () => {
        const { root } = await setup("/cuentas");
        const current = root.querySelectorAll("a[aria-current='page']");
        expect(current).toHaveLength(1);
        expect(query(root, "a[aria-current='page']").textContent.trim()).toBe("Cuentas");
        expect(query(root, "a[aria-current='page']").className).toContain("bg-surface-container");
        expect(root.querySelector("a[href='/']")?.getAttribute("aria-current")).toBeNull();
    });

    it.each(["/cortes", "/pagos-recurrentes", "/pagos-recurrentes/abc"])(
        "%s ilumina «Pagos» y no «Hogar»",
        async (url) => {
            const { link, root } = await setup(url);
            expect(link("Pagos").getAttribute("aria-current")).toBe("page");
            expect(link("Pagos").className).toContain("bg-surface-container");
            expect(link("Hogar").getAttribute("aria-current")).toBeNull();
            expect(root.querySelectorAll("a[aria-current='page']")).toHaveLength(1);
        },
    );

    it.each([
        "/grupo",
        "/grupo/abc",
        "/gastos-grupo",
        "/balances",
        "/liquidaciones",
        "/deudas",
        "/listas",
        "/prestamos",
        "/inversiones",
        "/presupuestos",
        "/reportes",
        "/categorias",
        "/actividad",
    ])("%s ilumina «Hogar» y no «Pagos»", async (url) => {
        const { link, root } = await setup(url);
        expect(link("Hogar").getAttribute("aria-current")).toBe("page");
        expect(link("Pagos").getAttribute("aria-current")).toBeNull();
        expect(root.querySelectorAll("a[aria-current='page']")).toHaveLength(1);
    });

    it("/movimientos/nuevo no activa «Movimientos» y la pestaña de plazos tampoco ilumina «Pagos»", async () => {
        const first = await setup("/movimientos/nuevo");
        expect(first.root.querySelector("a[aria-current='page']")).toBeNull();
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const second = await setup("/movimientos?vista=plazos");
        expect(second.link("Movimientos").getAttribute("aria-current")).toBe("page");
        expect(second.link("Pagos").getAttribute("aria-current")).toBeNull();
    });

    it("sin las rutas de pagos no pinta «Pagos» y sin las del hogar no pinta «Hogar»", async () => {
        const { host, fixture, root } = await setup();
        host.items.set(host.items().filter((item) => item.zone !== "pagos"));
        fixture.detectChanges();
        expect([...root.querySelectorAll("nav > ul > li")].map((li) => li.textContent.trim())).toEqual([
            "Inicio",
            "Cuentas",
            "Movimientos",
            "Hogar",
            "Contactos",
        ]);
        host.items.set(host.items().filter((item) => item.zone !== "hogar" && item.zone !== "seguimiento"));
        fixture.detectChanges();
        expect([...root.querySelectorAll("nav > ul > li")].map((li) => li.textContent.trim())).toEqual([
            "Inicio",
            "Cuentas",
            "Movimientos",
            "Contactos",
        ]);
    });

    it("los enlaces miden al menos 44 px de alto (min-h-11)", async () => {
        const { root } = await setup();
        for (const anchor of root.querySelectorAll("nav a")) {
            expect(anchor.classList.contains("min-h-11")).toBe(true);
        }
    });
});
