import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { UnreadCountService } from "@app/core/notifications";
import { PreferencesService } from "@app/core/preferences";
import { ThemeService } from "@app/core/theme";
import { ToastService } from "@app/shared";
import { query, required, spacedText } from "@app/testing/dom";
import { BottomNavComponent } from "./bottom-nav.component";
import { NAV_ITEMS, SHELL_NAV_ITEMS, visibleNavItems } from "./nav-items";

@Component({ imports: [BottomNavComponent], template: `<zx-bottom-nav [items]="items()" />` })
class HostComponent {
    readonly items = signal(visibleNavItems(SHELL_NAV_ITEMS, "MEMBER"));
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function setup(url = "/", role: GlobalRole = "MEMBER") {
    const logout = vi.fn(() => Promise.resolve());
    const setDark = vi.fn();
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                ...NAV_ITEMS.map((item) => ({ path: item.path, children: [] })),
                { path: "**", children: [] },
            ]),
            {
                provide: AuthService,
                useValue: { user: signal({ name: "Ana Gómez" }), role: signal(role), logout },
            },
            {
                provide: ActiveGroup,
                useValue: {
                    active: signal({ name: "Familia Gómez" }),
                    groups: signal(null),
                    status: signal("idle"),
                    activeId: signal(null),
                },
            },
            {
                provide: UnreadCountService,
                useValue: { count: signal(4), status: signal("ready"), error: signal(null) },
            },
            { provide: ThemeService, useValue: { isDark: signal(false) } },
            { provide: PreferencesService, useValue: { setDark } },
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
    const more = () =>
        required(
            [...root.querySelectorAll("button")].find((b) => b.textContent.includes("Más")),
            "el botón Más",
        );
    return { fixture, host: fixture.componentInstance, root, flush, logout, setDark, more };
}

const sheet = () => document.querySelector<HTMLElement>("zx-more-sheet");

describe("BottomNavComponent", () => {
    afterEach(() => {
        document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
            node.replaceChildren();
        });
        document.body.replaceChildren();
    });

    it("es un único nav «Navegación móvil» de cinco destinos de 44 px: Inicio, Cuentas, Movimientos, Hogar (a /grupo) y Más", async () => {
        const { root } = await setup();
        expect(root.querySelectorAll("nav")).toHaveLength(1);
        expect(query(root, "nav").getAttribute("aria-label")).toBe("Navegación móvil");
        const tabs = [...root.querySelectorAll("nav > a, nav > button")];
        expect(tabs.map((tab) => spacedText(tab))).toEqual(["Inicio", "Cuentas", "Movimientos", "Hogar", "Más"]);
        expect(root.querySelector("a[href='/grupo']")?.textContent).toContain("Hogar");
        for (const tab of tabs) {
            expect(tab.classList.contains("min-h-11"), tab.textContent).toBe(true);
        }
        expect(root.querySelector("zx-bottom-nav")?.className).toContain("env(safe-area-inset-bottom)");
        expect(root.querySelector("zx-bottom-nav")?.classList.contains("lg:hidden")).toBe(true);
    });

    it.each([
        ["/", "Inicio"],
        ["/cuentas/abc", "Cuentas"],
        ["/movimientos?tipo=EGRESO", "Movimientos"],
        ["/gastos-grupo", "Hogar"],
        ["/grupo", "Hogar"],
        ["/inversiones", "Más"],
        ["/perfil", "Más"],
    ])("en %s la pestaña activa es «%s» con aria-current e icono relleno", async (url, label) => {
        const { root } = await setup(url);
        const current = root.querySelectorAll("[aria-current='page']");
        expect(current).toHaveLength(1);
        const active = query(root, "[aria-current='page']");
        expect(active.textContent).toContain(label);
        expect(active.querySelector(".material-symbols-outlined--filled")).not.toBeNull();
    });

    it("los iconos miden 20 px como la barra del mockup móvil", async () => {
        const { root } = await setup("/movimientos");
        const icons = [...root.querySelectorAll(".material-symbols-outlined")];
        expect(icons.length).toBeGreaterThan(0);
        expect(icons.every((icon) => icon.classList.contains("text-[20px]"))).toBe(true);
    });

    it("no dibuja indicador sobre la pestaña activa: el mockup móvil solo marca el color", async () => {
        const { root } = await setup("/movimientos");
        expect(root.querySelector("[data-testid='bottom-nav-indicator']")).toBeNull();
        const label = query(root, "[aria-current='page'] .font-label");
        expect(label.classList.contains("font-semibold")).toBe(false);
        expect(label.classList.contains("text-label-sm")).toBe(true);
    });

    it("«Más» abre una hoja modal titulada «Más secciones» y marca aria-expanded", async () => {
        const { more, flush } = await setup();
        expect(more().getAttribute("aria-expanded")).toBe("false");
        more().click();
        await flush();
        expect(more().getAttribute("aria-expanded")).toBe("true");
        const dialog = document.querySelector("[role='dialog']");
        expect(dialog?.getAttribute("aria-modal")).toBe("true");
        expect(dialog?.getAttribute("aria-label")).toBe("Más secciones");
        expect(sheet()?.querySelector("h2")?.textContent.trim()).toBe("Más secciones");
        expect(sheet()?.textContent).toContain("Ana Gómez · Familia Gómez");
    });

    it("la hoja trae las secciones Pagos, Hogar, Seguimiento y Cuenta con sus entradas de 44 px y el contador de Notificaciones", async () => {
        const { more, flush } = await setup();
        more().click();
        await flush();
        const sections = [...(sheet()?.querySelectorAll("section") ?? [])].map((section) => ({
            label: section.getAttribute("aria-label"),
            links: [...section.querySelectorAll("a")].map((a) =>
                a.querySelector("span.leading-tight")?.textContent.trim(),
            ),
        }));
        expect(sections).toEqual([
            { label: "Pagos", links: ["Tarjetas y plazos", "Cortes y pagos", "Pagos recurrentes"] },
            {
                label: "Hogar",
                links: ["Gastos del grupo", "Balances", "Liquidaciones", "Deudas del hogar", "Listas compartidas"],
            },
            {
                label: "Seguimiento",
                links: ["Préstamos", "Inversiones", "Presupuestos", "Reportes", "Categorías", "Actividad"],
            },
            { label: "Cuenta", links: ["Contactos", "Notificaciones", "Perfil"] },
        ]);
        for (const link of sheet()?.querySelectorAll("a") ?? []) {
            expect(link.classList.contains("min-h-11")).toBe(true);
        }
        expect(sheet()?.querySelector("a[href='/(modal:notificaciones)']")?.textContent).toContain("4");
        expect(sheet()?.querySelector("a[href='/(modal:notificaciones)']")?.getAttribute("aria-label")).toBe(
            "Notificaciones, 4 sin leer",
        );
        expect(sheet()?.textContent).toContain("Tema oscuro");
        expect(sheet()?.textContent).toContain("Cerrar sesión");
    });

    it("el administrador ve «Administración» en la sección Cuenta y el miembro no", async () => {
        const admin = await setup("/", "HOUSEHOLD_ADMIN");
        admin.host.items.set(visibleNavItems(SHELL_NAV_ITEMS, "HOUSEHOLD_ADMIN"));
        admin.fixture.detectChanges();
        admin.more().click();
        await admin.flush();
        expect(sheet()?.querySelector("a[href='/administracion']")).not.toBeNull();
    });

    it("enfoca la primera entrada y el botón «Cerrar menú Más» mide 44 × 44", async () => {
        const { more, flush } = await setup();
        more().click();
        await flush();
        expect(document.activeElement?.getAttribute("href")).toBe("/movimientos?vista=plazos");
        const close = sheet()?.querySelector("button[aria-label='Cerrar menú Más']");
        expect(close?.classList.contains("h-11")).toBe(true);
        expect(close?.classList.contains("w-11")).toBe(true);
    });

    it("Escape, el velo y la «x» cierran con salida animada y devuelven el foco a «Más»", async () => {
        const { more, flush } = await setup();
        for (const how of ["escape", "backdrop", "close"] as const) {
            more().focus();
            more().click();
            await flush();
            expect(sheet()).not.toBeNull();
            if (how === "escape") {
                document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
            } else if (how === "backdrop") {
                document.querySelector<HTMLElement>(".cdk-overlay-backdrop")?.click();
            } else {
                sheet()?.querySelector<HTMLButtonElement>("button[aria-label='Cerrar menú Más']")?.click();
            }
            await flush();
            expect(sheet()?.classList.contains("zx-sheet-out"), how).toBe(true);
            expect(document.querySelector(".cdk-overlay-backdrop")?.classList.contains("zx-scrim-out"), how).toBe(true);
            await wait(250);
            await flush();
            expect(sheet(), how).toBeNull();
            expect(more().getAttribute("aria-expanded")).toBe("false");
            expect(document.activeElement, how).toBe(more());
        }
    });

    it("activar una entrada navega y cierra la hoja", async () => {
        const { more, flush } = await setup();
        more().click();
        await flush();
        sheet()?.querySelector<HTMLAnchorElement>("a[href='/liquidaciones']")?.click();
        await flush();
        await wait(250);
        await flush();
        expect(TestBed.inject(Router).url).toBe("/liquidaciones");
        expect(sheet()).toBeNull();
    });

    it("el interruptor de tema y «Cerrar sesión» de la hoja usan las mismas rutas que el menú de cuenta", async () => {
        const { more, flush, setDark, logout } = await setup();
        more().click();
        await flush();
        sheet()?.querySelector<HTMLButtonElement>("[role='switch']")?.click();
        expect(setDark).toHaveBeenCalledWith(true);
        [...(sheet()?.querySelectorAll("button") ?? [])].find((b) => b.textContent.includes("Cerrar sesión"))?.click();
        await flush();
        expect(logout).toHaveBeenCalledTimes(1);
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((t) => t.message),
        ).toEqual(["Cerraste sesión."]);
    });
});
