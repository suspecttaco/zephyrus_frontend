import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { InstallService, type InstallMode } from "@app/core/install/install.service";
import { UnreadCountService } from "@app/core/notifications";
import { query, required, spacedText } from "@app/testing/dom";
import { BottomNavComponent } from "./bottom-nav.component";
import { NAV_ITEMS, SHELL_NAV_ITEMS, visibleNavItems } from "./nav-items";

@Component({ imports: [BottomNavComponent], template: `<zx-bottom-nav [items]="items()" />` })
class HostComponent {
    readonly items = signal(visibleNavItems(SHELL_NAV_ITEMS, "MEMBER"));
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function setup(url = "/", role: GlobalRole = "MEMBER") {
    const mode = signal<InstallMode>("none");
    const install = vi.fn(() => Promise.resolve());
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                ...NAV_ITEMS.map((item) => ({ path: item.path, children: [] })),
                { path: "**", children: [] },
            ]),
            {
                provide: AuthService,
                useValue: { user: signal({ name: "Ana Gómez" }), role: signal(role) },
            },
            { provide: InstallService, useValue: { mode, install } },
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
    return { fixture, host: fixture.componentInstance, root, flush, more, mode, install };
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
        ["/cortes", "Más"],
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

    it("la hoja es la lista plana del mockup, sin encabezados, tema ni cierre de sesión", async () => {
        const { more, flush } = await setup();
        more().click();
        await flush();
        const links = [...(sheet()?.querySelectorAll("a") ?? [])];
        expect(links.map((a) => a.querySelector("span.leading-tight")?.textContent.trim())).toEqual([
            "Tarjetas y plazos",
            "Pagos recurrentes",
            "Contactos",
            "Préstamos",
            "Inversiones",
            "Presupuestos",
            "Mis reportes",
            "Reportes del hogar",
            "Actividad",
            "Notificaciones",
            "Novedades",
            "Enviar comentario",
            "Perfil",
        ]);
        expect(sheet()?.querySelector("section, h3, [role='switch']")).toBeNull();
        expect(sheet()?.textContent).not.toContain("Cerrar sesión");
        for (const link of links) {
            expect(link.classList.contains("min-h-11")).toBe(true);
        }
        const accented = links.filter((a) => a.querySelector(".material-symbols-outlined.text-primary") !== null);
        expect(accented.map((a) => a.getAttribute("href"))).toEqual([
            "/movimientos?vista=plazos",
            "/pagos-recurrentes",
            "/inversiones",
        ]);
        expect(sheet()?.querySelector("a[href='/(modal:comentario)']")?.textContent).toContain("Enviar comentario");
        expect(sheet()?.querySelector("a[href='/novedades']")?.textContent).toContain("Novedades");
        const notices = sheet()?.querySelector("a[href='/(modal:notificaciones)']");
        expect(notices?.textContent).toContain("4");
        expect(notices?.getAttribute("aria-label")).toBe("Notificaciones, 4 sin leer");
    });

    const installEntry = () =>
        [...(sheet()?.querySelectorAll<HTMLElement>("li > *") ?? [])].find((item) =>
            item.textContent.includes("Instalar la app"),
        );

    it("la hoja «Más» no trae «Instalar la app» si no se puede instalar (R6)", async () => {
        const { more, flush } = await setup();
        more().click();
        await flush();
        expect(sheet()).not.toBeNull();
        expect(installEntry()).toBeUndefined();
    });

    it("en modo nativo va tras «Enviar comentario», abre el diálogo del navegador y cierra la hoja (R3, R4)", async () => {
        const { more, flush, mode, install } = await setup();
        mode.set("native");
        more().click();
        await flush();
        const entry = installEntry();
        expect(entry?.tagName).toBe("BUTTON");
        expect(entry?.closest("li")?.previousElementSibling?.textContent).toContain("Enviar comentario");
        entry?.click();
        await flush();
        expect(install).toHaveBeenCalledTimes(1);
        expect(sheet()).toBeNull();
    });

    it("en iOS enlaza al modal de pasos (R5)", async () => {
        const { more, flush, mode } = await setup();
        mode.set("ios");
        more().click();
        await flush();
        expect(installEntry()?.getAttribute("href")).toBe("/(modal:instalar)");
    });

    it.each(["Enviar comentario", "Notificaciones"])(
        "«%s» cierra la hoja al momento, antes de que se abra su modal",
        async (label) => {
            const { more, flush } = await setup();
            more().click();
            await flush();
            const link = [...(sheet()?.querySelectorAll("a") ?? [])].find((a) => a.textContent.includes(label));
            link?.click();
            expect(sheet()).toBeNull();
        },
    );

    it("el administrador ve «Administración» en la hoja", async () => {
        const admin = await setup("/", "SYSTEM_ADMIN");
        admin.host.items.set(visibleNavItems(SHELL_NAV_ITEMS, "SYSTEM_ADMIN"));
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
        sheet()?.querySelector<HTMLAnchorElement>("a[href='/actividad']")?.click();
        await flush();
        await wait(250);
        await flush();
        expect(TestBed.inject(Router).url).toBe("/actividad");
        expect(sheet()).toBeNull();
    });

    it("con la hoja abierta la barra queda por encima del velo y «Más» la cierra", async () => {
        const { root, more, flush } = await setup();
        const bar = query(root, "zx-bottom-nav");
        expect(bar.style.zIndex).toBe("");
        more().click();
        await flush();
        expect(bar.style.zIndex).toBe("1001");
        expect([...root.querySelectorAll("[aria-current='page']")]).toEqual([more()]);
        more().click();
        await wait(250);
        await flush();
        expect(sheet()).toBeNull();
        expect(bar.style.zIndex).toBe("");
    });

    it("una pestaña de la barra cierra la hoja al navegar", async () => {
        const { root, more, flush } = await setup("/perfil");
        more().click();
        await flush();
        query(root, "nav a[href='/cuentas']").click();
        await flush();
        await wait(250);
        await flush();
        expect(TestBed.inject(Router).url).toBe("/cuentas");
        expect(sheet()).toBeNull();
    });
});
