import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { UnreadCountService } from "@app/core/notifications";
import { PreferencesService } from "@app/core/preferences";
import { ThemeService } from "@app/core/theme";
import { HeaderRefresh } from "@app/shared";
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
            { provide: ThemeService, useValue: { isDark: signal(false) } },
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

    it("escritorio (lg): 64 px, marca «Z» y «Zephyrus» a /, navegación y acciones de la derecha en orden", () => {
        const { root } = setup();
        const desktop = query(root, "[data-testid='header-desktop']");
        expect(desktop.classList.contains("hidden")).toBe(true);
        expect(desktop.classList.contains("lg:flex")).toBe(true);
        expect(desktop.classList.contains("h-16")).toBe(true);
        const brand = query(desktop, "a[href='/']");
        expect(brand.textContent).toContain("Z");
        expect(brand.textContent).toContain("Zephyrus");
        expect(desktop.querySelector("nav[aria-label='Navegación principal']")).not.toBeNull();
        const right = [...query(desktop, ":scope > div:last-child").children].map((child) => child.tagName);
        expect(right).toEqual([
            "ZX-HOUSEHOLD-SWITCHER",
            "ZX-HEADER-REFRESH",
            "ZX-NOTIFICATION-BELL",
            "ZX-REGISTER-MENU",
            "ZX-ACCOUNT-MENU",
        ]);
    });

    it("el contenido de escritorio mide siempre max-w-content con el mismo relleno, sin variante ancha", () => {
        const { root } = setup();
        const desktop = query(root, "[data-testid='header-desktop']");
        expect(desktop.classList.contains("max-w-content")).toBe(true);
        expect(desktop.classList.contains("max-w-wide")).toBe(false);
        expect(desktop.classList.contains("lg:px-gutter-md")).toBe(true);
        expect(desktop.classList.contains("xl:px-gutter-xl")).toBe(true);
    });

    it("móvil (< lg): 64 px con «Z», el título del destino como párrafo (no h1), Registrar y campana, sin botón de refrescar (el gesto del navegador ya recarga)", () => {
        const { fixture, host, root } = setup();
        const mobile = query(root, "[data-testid='header-mobile']");
        expect(mobile.classList.contains("lg:hidden")).toBe(true);
        expect(mobile.classList.contains("h-16")).toBe(true);
        const title = query(mobile, "[data-testid='header-title']");
        expect(title.tagName).toBe("P");
        expect(title.textContent.trim()).toBe("Cuentas");
        expect(title.classList.contains("font-headline")).toBe(true);
        host.title.set("Zephyrus");
        fixture.detectChanges();
        expect(title.textContent.trim()).toBe("Zephyrus");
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
});
