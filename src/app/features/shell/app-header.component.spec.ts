import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { UnreadCountService } from "@app/core/notifications";
import { PreferencesService } from "@app/core/preferences";
import { ThemeService } from "@app/core/theme";
import { HeaderContext, HeaderRefresh, modalLink } from "@app/shared";
import { query } from "@app/testing/dom";
import { AppHeaderComponent } from "./app-header.component";
import { SHELL_NAV_ITEMS, visibleNavItems } from "./nav-items";

@Component({
    imports: [AppHeaderComponent],
    template: `<zx-app-header [items]="items" [title]="title()" />`,
})
class HostComponent {
    readonly items = visibleNavItems(SHELL_NAV_ITEMS, "MEMBER");
    readonly title = signal("Cuentas");
}

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            {
                provide: UnreadCountService,
                useValue: { count: signal(3), status: signal("ready"), error: signal(null), refresh: vi.fn() },
            },
            { provide: AuthService, useValue: { user: signal({ name: "Ana Gómez" }), role: signal("MEMBER") } },
            {
                provide: ActiveGroup,
                useValue: {
                    active: signal({ name: "Familia" }),
                    groups: signal([]),
                    status: signal("ready"),
                    activeId: signal(null),
                },
            },
            { provide: ThemeService, useValue: { isDark: signal(false), palette: signal("bosque") } },
            { provide: PreferencesService, useValue: { setDark: vi.fn() } },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return { fixture, host: fixture.componentInstance, root: fixture.nativeElement as HTMLElement };
}

describe("AppHeaderComponent", () => {
    it("una cabecera sticky bajo el aviso de conexión, con borde inferior, fondo surface y zonas seguras", () => {
        const { root } = setup();
        const header = query(root, "header");
        for (const name of [
            "sticky",
            "top-0",
            "z-30",
            "border-b",
            "border-outline-variant",
            "bg-surface",
            "zx-below-banner-top",
        ]) {
            expect(header.classList.contains(name), name).toBe(true);
        }
        for (const side of ["top", "left", "right"]) {
            expect(header.className).toContain(`env(safe-area-inset-${side})`);
        }
        expect(header.classList.contains("fixed")).toBe(false);
        expect(header.classList.contains("pointer-events-none")).toBe(false);
    });

    it("escritorio (lg): 64 px, isotipo y «Zaldeo» a /, navegación y acciones de la derecha en orden", () => {
        const { root } = setup();
        const desktop = query(root, "[data-testid='header-desktop']");
        expect(desktop.classList.contains("hidden")).toBe(true);
        expect(desktop.classList.contains("lg:flex")).toBe(true);
        expect(desktop.classList.contains("h-16")).toBe(true);
        const brand = query(desktop, "a[href='/']");
        expect(brand.textContent.trim()).toBe("Zaldeo");
        expect(brand.querySelector("zx-brand-mark svg")?.getAttribute("width")).toBe("30");
        expect(desktop.querySelector("nav[aria-label='Navegación principal']")).not.toBeNull();
        const right = [...query(desktop, ":scope > div:last-child").children].map((child) => child.tagName);
        expect(right).toEqual(["ZX-HEADER-REFRESH", "ZX-NOTIFICATION-BELL", "ZX-REGISTER-MENU", "ZX-ACCOUNT-MENU"]);
        expect(desktop.querySelector("zx-household-switcher, select")).toBeNull();
    });

    it("el contenido de escritorio mide siempre max-w-content con el mismo relleno, sin variante ancha", () => {
        const { root } = setup();
        const desktop = query(root, "[data-testid='header-desktop']");
        expect(desktop.classList.contains("max-w-content")).toBe(true);
        expect(desktop.classList.contains("max-w-wide")).toBe(false);
        expect(desktop.classList.contains("lg:px-gutter-md")).toBe(true);
        expect(desktop.classList.contains("xl:px-gutter-xl")).toBe(true);
    });

    it("móvil (< lg): 64 px con el isotipo, el título del destino como párrafo (no h1), Registrar y campana, sin botón de refrescar (el gesto del navegador ya recarga)", () => {
        const { fixture, host, root } = setup();
        const mobile = query(root, "[data-testid='header-mobile']");
        expect(mobile.classList.contains("lg:hidden")).toBe(true);
        expect(mobile.classList.contains("h-16")).toBe(true);
        const title = query(mobile, "[data-testid='header-title']");
        const home = query(mobile, "a[href='/']");
        expect(home.querySelector("zx-brand-mark svg")?.getAttribute("width")).toBe("30");
        expect(home.textContent.trim()).toBe("");
        expect(title.tagName).toBe("P");
        expect(title.textContent.trim()).toBe("Cuentas");
        expect(title.classList.contains("font-headline")).toBe(true);
        host.title.set("Zaldeo");
        fixture.detectChanges();
        expect(title.textContent.trim()).toBe("Zaldeo");
        expect(root.querySelectorAll("h1")).toHaveLength(0);
        const right = [...mobile.querySelectorAll(":scope > div:last-child > *")].map((child) => child.tagName);
        expect(right).toEqual(["ZX-REGISTER-MENU", "ZX-NOTIFICATION-BELL"]);
        expect(mobile.querySelector("zx-household-switcher")).toBeNull();
    });

    it("la campana conserva su nombre con el recuento y su insignia en ambas cabeceras", () => {
        const { root } = setup();
        const bells = root.querySelectorAll("zx-notification-bell button");
        expect(bells).toHaveLength(2);
        for (const bell of bells) {
            expect(bell.getAttribute("aria-label")).toBe("Notificaciones, 3 sin leer");
            expect(bell.classList.contains("h-11")).toBe(true);
            expect(bell.textContent).toContain("3");
        }
        expect(query(root, "zx-notification-bell").className).toContain("[&>button]:rounded-full");
    });

    it("el botón de refrescar solo existe en la cabecera de escritorio y mientras una vista se conecta", () => {
        const { fixture, root } = setup();
        expect(root.querySelector("[data-testid='header-refresh']")).toBeNull();
        const disconnect = TestBed.inject(HeaderRefresh).connect({
            run: vi.fn(),
            busy: signal(false),
            label: signal("Actualizar"),
        });
        fixture.detectChanges();
        expect(root.querySelectorAll("[data-testid='header-refresh']")).toHaveLength(1);
        expect(query(root, "[data-testid='header-desktop'] [data-testid='header-refresh']")).not.toBeNull();
        expect(root.querySelector("[data-testid='header-mobile'] [data-testid='header-refresh']")).toBeNull();
        disconnect();
        fixture.detectChanges();
        expect(root.querySelector("[data-testid='header-refresh']")).toBeNull();
    });

    describe("cabecera de detalle en móvil", () => {
        const detail = { title: "Nómina Ana", backLabel: "Volver a cuentas", backLink: "/cuentas" };

        it("sin vista de detalle no existe y la barra móvil de siempre se ve en todos los anchos", () => {
            const { root } = setup();
            expect(root.querySelector("[data-testid='header-context']")).toBeNull();
            const mobile = query(root, "[data-testid='header-mobile']");
            expect(mobile.classList.contains("flex")).toBe(true);
            expect(mobile.classList.contains("hidden")).toBe(false);
        });

        it("con una vista de detalle conectada muestra regreso de 44 px con su nombre, el título y las dos acciones, solo bajo 768 px", () => {
            const { fixture, root } = setup();
            TestBed.inject(HeaderContext).connect(detail);
            fixture.detectChanges();
            const bar = query(root, "[data-testid='header-context']");
            for (const name of ["flex", "h-16", "items-center", "justify-between", "px-gutter-md", "md:hidden"]) {
                expect(bar.classList.contains(name), name).toBe(true);
            }
            const back = query(bar, "a[aria-label='Volver a cuentas']");
            expect(back.getAttribute("href")).toBe("/cuentas");
            for (const name of ["h-11", "w-11", "rounded-full"]) {
                expect(back.classList.contains(name), name).toBe(true);
            }
            expect(query(back, ".material-symbols-outlined").textContent).toBe("arrow_back");
            const title = query(bar, "[data-testid='header-context-title']");
            expect(title.textContent.trim()).toBe("Nómina Ana");
            for (const name of ["font-headline", "text-headline-md", "truncate"]) {
                expect(title.classList.contains(name), name).toBe(true);
            }
            expect(title.tagName).toBe("P");
            expect(root.querySelectorAll("h1")).toHaveLength(0);
            const right = [...bar.querySelectorAll(":scope > div:last-child > *")].map((child) => child.tagName);
            expect(right).toEqual(["ZX-REGISTER-MENU", "ZX-NOTIFICATION-BELL"]);
        });

        it("con una acción como enlace la pinta de 44 px a la izquierda de la campana y sin el menú Registrar", () => {
            const { fixture, root } = setup();
            TestBed.inject(HeaderContext).connect({
                ...detail,
                action: { label: "Nuevo pago", icon: "add", link: "/pagos-recurrentes/nuevo" },
            });
            fixture.detectChanges();
            const bar = query(root, "[data-testid='header-context']");
            const action = query(bar, "[data-testid='header-action']");
            expect(action.tagName).toBe("A");
            expect(action.getAttribute("href")).toBe("/pagos-recurrentes/nuevo");
            for (const name of ["min-h-11", "rounded-full", "bg-primary", "text-on-primary", "px-3.5", "gap-1.5"]) {
                expect(action.classList.contains(name), name).toBe(true);
            }
            expect(action.textContent).toContain("add");
            expect(action.textContent).toContain("Nuevo pago");
            const right = [...bar.querySelectorAll(":scope > div:last-child > *")].map((child) => child.tagName);
            expect(right).toEqual(["A", "ZX-NOTIFICATION-BELL"]);
        });

        it("una acción con run es un botón redondo de solo icono con nombre accesible que la ejecuta", () => {
            const { fixture, root } = setup();
            const run = vi.fn();
            TestBed.inject(HeaderContext).connect({
                ...detail,
                action: { label: "Actualizar", icon: "refresh", run },
            });
            fixture.detectChanges();
            const bar = query(root, "[data-testid='header-context']");
            const action = query(bar, "[data-testid='header-action']");
            expect(action.tagName).toBe("BUTTON");
            expect(action.getAttribute("type")).toBe("button");
            expect(action.getAttribute("aria-label")).toBe("Actualizar");
            expect(action.textContent.trim()).toBe("refresh");
            for (const name of ["h-11", "w-11", "rounded-full", "border", "bg-surface"]) {
                expect(action.classList.contains(name), name).toBe(true);
            }
            action.click();
            expect(run).toHaveBeenCalledOnce();
            const right = [...bar.querySelectorAll(":scope > div:last-child > *")].map((child) => child.tagName);
            expect(right).toEqual(["BUTTON", "ZX-NOTIFICATION-BELL"]);
        });

        it("una acción que abre un modal cuelga de la raíz como salida auxiliar", () => {
            const { fixture, root } = setup();
            TestBed.inject(HeaderContext).connect({
                ...detail,
                action: { label: "Nuevo pago", icon: "add", link: modalLink("pago-recurrente", "nuevo") },
            });
            fixture.detectChanges();
            const action = query(root, "[data-testid='header-action']");
            expect(action.getAttribute("href")).toBe("/(modal:pago-recurrente/nuevo)");
        });

        it("una vista de nivel superior sin regreso lleva el isotipo a inicio, su título y la acción antes de la campana", () => {
            const { fixture, root } = setup();
            TestBed.inject(HeaderContext).connect({
                title: "Hogar",
                action: { label: "Nuevo grupo", icon: "add", link: "/grupo/nuevo" },
            });
            fixture.detectChanges();
            const bar = query(root, "[data-testid='header-context']");
            expect(bar.querySelector("a[aria-label^='Volver']")).toBeNull();
            expect(bar.querySelector(".material-symbols-outlined")?.textContent).not.toBe("arrow_back");
            const home = query(bar, "[data-testid='header-context-home']");
            expect(home.getAttribute("href")).toBe("/");
            expect(home.querySelector("zx-brand-mark svg")?.getAttribute("width")).toBe("30");
            for (const name of ["h-8", "w-8", "rounded-full"]) {
                expect(home.classList.contains(name), name).toBe(true);
            }
            expect(query(bar, "[data-testid='header-context-title']").textContent.trim()).toBe("Hogar");
            expect(bar.querySelector("div")?.classList.contains("gap-gutter-sm")).toBe(true);
            const action = query(bar, "[data-testid='header-action']");
            expect(action.textContent).toContain("Nuevo grupo");
            expect(action.getAttribute("href")).toBe("/grupo/nuevo");
            const right = [...bar.querySelectorAll(":scope > div:last-child > *")].map((child) => child.tagName);
            expect(right).toEqual(["A", "ZX-NOTIFICATION-BELL"]);
        });

        it("con regreso el isotipo no aparece y el hueco vuelve a ser gap-gutter-xs", () => {
            const { fixture, root } = setup();
            TestBed.inject(HeaderContext).connect(detail);
            fixture.detectChanges();
            const bar = query(root, "[data-testid='header-context']");
            expect(bar.querySelector("[data-testid='header-context-home']")).toBeNull();
            expect(bar.querySelector("div")?.classList.contains("gap-gutter-xs")).toBe(true);
        });

        it("la barra móvil de siempre solo se ve desde 768 px mientras haya detalle (tabletas)", () => {
            const { fixture, root } = setup();
            TestBed.inject(HeaderContext).connect(detail);
            fixture.detectChanges();
            const mobile = query(root, "[data-testid='header-mobile']");
            expect(mobile.classList.contains("hidden")).toBe(true);
            expect(mobile.classList.contains("md:flex")).toBe(true);
            expect(mobile.classList.contains("lg:hidden")).toBe(true);
        });

        it("al soltar la vista vuelve a la barra de siempre", () => {
            const { fixture, root } = setup();
            const release = TestBed.inject(HeaderContext).connect(detail);
            fixture.detectChanges();
            release();
            fixture.detectChanges();
            expect(root.querySelector("[data-testid='header-context']")).toBeNull();
            expect(query(root, "[data-testid='header-mobile']").classList.contains("flex")).toBe(true);
        });
    });
});

describe("cabecera: acción bloqueada por tope (F66)", () => {
    const action = { label: "Nuevo hogar", icon: "add", link: ["/grupo"] };
    const detail = { title: "Grupo", backLabel: "Volver", backLink: "/" };

    it("queda como botón enfocable que señala el motivo en vez de enlace", () => {
        const { fixture, root } = setup();
        TestBed.inject(HeaderContext).connect({ ...detail, action: { ...action, blockedBy: "motivo" } });
        fixture.detectChanges();
        const control = query(root, "[data-testid='header-action']");
        expect(control.tagName).toBe("BUTTON");
        expect(control.getAttribute("aria-disabled")).toBe("true");
        expect(control.getAttribute("aria-describedby")).toBe("motivo");
        expect(control.hasAttribute("disabled")).toBe(false);
    });
});
