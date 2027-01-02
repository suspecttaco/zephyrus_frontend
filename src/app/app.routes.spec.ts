import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { ApplicationRef, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import type { Routes } from "@angular/router";
import { routes } from "@app/app.routes";
import { anonymousGuard, authGuard, AuthService, type AuthStatus, type GlobalRole } from "@app/core/auth";
import { writeAccessGuard } from "@app/features/accounts/accounts.guards";
import { expenseCreateGuard, expenseEditGuard } from "@app/features/group-expenses/expenses.guards";
import { groupCreateGuard } from "@app/features/groups/groups.guards";
import { modalLeaveGuard, ModalRouteHostComponent } from "@app/shared";
import { AllMovementsPageComponent } from "@app/features/accounts/movements/all-movements-page.component";
import { ADMIN_NAV_ITEM, availableNavItems, NAV_ITEMS } from "@app/features/shell/nav-items";
import { AccessPageComponent } from "@app/features/auth/access-page.component";
import { ShellComponent } from "@app/features/shell/shell.component";

const dom = (harness: RouterTestingHarness) => harness.fixture.nativeElement as HTMLElement;

// Destino de la cabecera: enlace directo o, si cuelga de Pagos u Hogar, el enlace simple de su zona.
function navEntry(harness: RouterTestingHarness, href: string): HTMLElement | null {
    const item = NAV_ITEMS.find((entry) => `/${entry.path}` === href);
    const target =
        item?.zone === "pagos" ? "/cortes" : item?.zone === "hogar" || item?.zone === "seguimiento" ? "/grupo" : href;
    return dom(harness).querySelector<HTMLElement>(`zx-top-nav a[href^='${target}']`);
}

const settleModal = async () => {
    for (let index = 0; index < 4; index += 1) {
        TestBed.inject(ApplicationRef).tick();
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
};

function setup(status: AuthStatus, role: GlobalRole = "MEMBER") {
    const auth = {
        status: signal<AuthStatus>(status).asReadonly(),
        restorePhase: () => "done",
        user: signal({
            id: "1",
            email: "a@b.c",
            name: "Ana",
            role: "MEMBER",
            createdAt: "2026-12-01T00:00:00.000Z",
            emailVerified: true,
        }).asReadonly(),
        role: signal<GlobalRole>(role).asReadonly(),
        logout: vi.fn(),
        accessToken: () => null,
    };
    TestBed.configureTestingModule({
        providers: [
            provideRouter(routes),
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
        ],
    });
    return TestBed.inject(Router);
}

describe("app.routes", () => {
    it("cada ruta hija del shell con vista tiene entrada en el catálogo de navegación (sin huérfanas) y viceversa", () => {
        const children = (routes.find((route) => route.path === "")?.children ?? []).filter(
            (route) => route.outlet === undefined,
        );
        // «categorias» solo redirige enlaces antiguos a la sección del detalle de grupo: no es una vista.
        const paths = children
            .map((child) => child.path)
            .filter((path): path is string => path !== undefined && path !== "**" && path !== "categorias");
        const cataloged = [...NAV_ITEMS, ADMIN_NAV_ITEM].flatMap((item) => [item.path, ...(item.also ?? [])]);
        expect(paths.filter((path) => !cataloged.includes(path))).toEqual([]);
        const modals = (routes.find((route) => route.path === "")?.children ?? [])
            .filter((route) => route.outlet === "modal")
            .map((route) => route.path);
        // «comentario» no tiene vista propia: solo existe como modal.
        expect(cataloged.filter((path) => !paths.includes(path))).toEqual(["comentario"]);
        expect(modals).toContain("comentario");
        // En móvil estos se alcanzan desde sus vistas; ningún otro puede quedar fuera de la hoja y de la barra.
        const outside = [...NAV_ITEMS, ADMIN_NAV_ITEM].filter((item) => item.sheet !== true && item.tab !== true);
        expect(outside.map((item) => item.id)).toEqual([
            "cutoffs",
            "group-expenses",
            "balances",
            "settlements",
            "debts",
            "lists",
        ]);
    });

    it("las pantallas de los enlaces del correo se abren sin guardas, fuera del shell y diferidas", () => {
        for (const [path, title] of [
            ["verificar-correo", "Verificar correo · Zaldeo"],
            ["restablecer-contrasena", "Restablecer contraseña · Zaldeo"],
        ]) {
            const route = routes.find((candidate) => candidate.path === path);
            expect(route?.loadComponent).toBeTypeOf("function");
            expect(route?.canActivate).toBeUndefined();
            expect(route?.title).toBe(title);
        }
        const shell = routes.find((route) => route.path === "");
        expect(shell?.children?.some((child) => child.path === "contrasena" && child.outlet === "modal")).toBe(true);
    });

    it("declara /acceso con carga diferida, guarda y título", () => {
        const access = routes.find((route) => route.path === "acceso");
        expect(access?.loadChildren).toBeTypeOf("function");
        expect(access?.canActivate).toEqual([anonymousGuard]);
        expect(access?.title).toBe("Acceso · Zaldeo");
    });

    it("el padre autenticado lleva authGuard y el shell diferido; sus hijos son inicio, perfil, cuentas, movimientos, tarjetas, cortes, pagos-recurrentes, grupo, gastos-grupo, balances, liquidaciones, deudas, notificaciones, actividad, contactos, prestamos, inversiones, presupuestos, reportes, reportes-hogar, categorias, listas, novedades, administracion y ** al final", () => {
        const shell = routes.find((route) => route.path === "");
        expect(shell?.canActivate).toEqual([authGuard]);
        expect(shell?.loadComponent).toBeTypeOf("function");
        const children = (shell?.children ?? []).filter((route) => route.outlet === undefined);
        expect(children.map((child) => child.path)).toEqual([
            "",
            "perfil",
            "cuentas",
            "movimientos",
            "tarjetas",
            "cortes",
            "pagos-recurrentes",
            "grupo",
            "gastos-grupo",
            "balances",
            "liquidaciones",
            "deudas",
            "notificaciones",
            "actividad",
            "contactos",
            "prestamos",
            "inversiones",
            "presupuestos",
            "reportes",
            "reportes-hogar",
            "categorias",
            "listas",
            "novedades",
            "administracion",
            "**",
        ]);
        expect(children[0]?.title).toBe("Inicio · Zaldeo");
        expect(children[0]?.pathMatch).toBe("full");
        expect(children[1]?.title).toBe("Perfil · Zaldeo");
        expect(children[2]?.title).toBe("Cuentas · Zaldeo");
        expect(children[2]?.loadChildren).toBeTypeOf("function");
        expect(children.at(-15)?.path).toBe("liquidaciones");
        expect(children.at(-15)?.loadChildren).toBeTypeOf("function");
        expect(children.at(-14)?.path).toBe("deudas");
        expect(children.at(-14)?.loadChildren).toBeTypeOf("function");
        expect(children.at(-13)?.path).toBe("notificaciones");
        expect(children.at(-13)?.loadChildren).toBeTypeOf("function");
        expect(children.at(-12)?.path).toBe("actividad");
        expect(children.at(-12)?.loadChildren).toBeTypeOf("function");
        expect(children.at(-11)?.path).toBe("contactos");
        expect(children.at(-11)?.loadChildren).toBeTypeOf("function");
        expect(children.at(-10)?.path).toBe("prestamos");
        expect(children.at(-10)?.loadChildren).toBeTypeOf("function");
        expect(children.at(-9)?.path).toBe("inversiones");
        expect(children.at(-9)?.loadChildren).toBeTypeOf("function");
        for (const [offset, path] of [
            [-8, "presupuestos"],
            [-7, "reportes"],
            [-6, "reportes-hogar"],
            [-5, "categorias"],
            [-4, "listas"],
            [-3, "novedades"],
            [-2, "administracion"],
        ] as const) {
            expect(children.at(offset)?.path).toBe(path);
            expect(children.at(offset)?.loadChildren).toBeTypeOf("function");
        }
        expect(children.at(-1)?.title).toBe("No encontrada · Zaldeo");
        expect(routes.some((route) => route.path === "**")).toBe(false);
    });

    it("sin sesión / redirige a /acceso y carga la pantalla de acceso", async () => {
        const router = setup("anonymous");
        const harness = await RouterTestingHarness.create();
        const component = await harness.navigateByUrl("/", AccessPageComponent);
        expect(component).toBeInstanceOf(AccessPageComponent);
        expect(router.url).toBe("/acceso");
        expect(document.title).toBe("Acceso · Zaldeo");
    });

    it("sin sesión, una URL desconocida lleva a /acceso con retorno de la URL pedida", async () => {
        const router = setup("anonymous");
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/no-existe?x=1");
        expect(router.url).toBe("/acceso?retorno=%2Fno-existe%3Fx%3D1");
    });

    it("con sesión / carga el shell con la portada y /acceso redirige a /", async () => {
        const router = setup("authenticated");
        const harness = await RouterTestingHarness.create();
        const shell = await harness.navigateByUrl("/", ShellComponent);
        expect(shell).toBeInstanceOf(ShellComponent);
        expect(dom(harness).querySelector("zx-shell main#contenido zx-dashboard-page")).not.toBeNull();
        expect(document.title).toBe("Inicio · Zaldeo");
        await harness.navigateByUrl("/acceso");
        expect(router.url).toBe("/");
    });

    it("con sesión /perfil carga el perfil dentro del shell con su título", async () => {
        setup("authenticated");
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/perfil", ShellComponent);
        expect(dom(harness).querySelector("zx-shell main#contenido zx-profile-page")).not.toBeNull();
        expect(document.title).toBe("Perfil · Zaldeo");
    });

    it("/acceso/cuenta-eliminada es pública, fuera del shell, y con sesión redirige a inicio", async () => {
        const router = setup("anonymous");
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/acceso/cuenta-eliminada");
        expect(router.url).toBe("/acceso/cuenta-eliminada");
        expect(dom(harness).querySelector("zx-account-deleted-page h1")?.textContent.trim()).toBe(
            "Tu cuenta se eliminó",
        );
        expect(dom(harness).querySelector("zx-shell")).toBeNull();
        expect(document.title).toBe("Cuenta eliminada · Zaldeo");
    });

    it("con sesión /acceso/cuenta-eliminada redirige a /", async () => {
        const router = setup("authenticated");
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/acceso/cuenta-eliminada");
        expect(router.url).toBe("/");
    });

    it("con sesión /perfil/eliminar-cuenta carga la página de borrado dentro del shell", async () => {
        setup("authenticated");
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/perfil/eliminar-cuenta", ShellComponent);
        expect(dom(harness).querySelector("zx-shell main#contenido zx-delete-account-page")).not.toBeNull();
        expect(document.title).toBe("Eliminar cuenta · Zaldeo");
    });

    it("con sesión, una URL desconocida muestra la 404 dentro del shell sin redirigir", async () => {
        const router = setup("authenticated");
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/no-existe", ShellComponent);
        expect(router.url).toBe("/no-existe");
        expect(dom(harness).querySelector("zx-shell main#contenido zx-not-found-page")).not.toBeNull();
        expect(document.title).toBe("No encontrada · Zaldeo");
    });

    it("el enlace anterior /personas/** redirige a /contactos/** con consulta, fragmento y modal; el anónimo pasa por el acceso con la URL nueva", async () => {
        const router = setup("authenticated");
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/personas/deudas?estado=todas#lista", ShellComponent);
        expect(router.url).toBe("/contactos/deudas?estado=todas#lista");
        expect(document.title).toBe("Deudas por cobrar · Zaldeo");
        await harness.navigateByUrl("/personas(modal:cuenta/nueva)", ShellComponent);
        expect(router.url).toBe("/contactos(modal:cuenta/nueva)");
        TestBed.resetTestingModule();
        const anonymous = setup("anonymous");
        const other = await RouterTestingHarness.create();
        await other.navigateByUrl("/personas?buscar=ana");
        expect(anonymous.url).toBe("/acceso?retorno=%2Fcontactos%3Fbuscar%3Dana");
    });

    describe("cuentas", () => {
        it("con sesión /cuentas carga la lista dentro del shell con su título y «Cuentas» activo en la cabecera", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cuentas", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-accounts-page")).not.toBeNull();
            expect(document.title).toBe("Cuentas · Zaldeo");
            const link = navEntry(harness, "/cuentas");
            expect(link?.textContent).toContain("Cuentas");
            expect(link?.getAttribute("aria-current")).toBe("page");
        });

        it("el catálogo muestra «Cuentas» sin editar nav-items.ts", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(navEntry(harness, "/cuentas")).not.toBeNull();
        });

        it("el enlace anterior /cuentas/nueva abre el alta como modal sobre la lista, no el detalle de una cuenta «nueva»", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cuentas/nueva", ShellComponent);
            expect(router.url).toBe("/cuentas(modal:cuenta/nueva)");
            expect(dom(harness).querySelector("zx-accounts-page")).not.toBeNull();
            expect(dom(harness).querySelector("zx-account-detail-page")).toBeNull();
            expect(dom(harness).querySelector("zx-modal-route-host")).not.toBeNull();
            expect(document.title).toBe("Cuentas · Zaldeo");
            await vi.waitFor(async () => {
                await settleModal();
                expect(document.querySelector("zx-account-form-dialog")).not.toBeNull();
            });
        });

        it("/cuentas/:id carga el detalle y el enlace anterior /cuentas/:id/editar abre el modal sobre el detalle", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cuentas/abc", ShellComponent);
            expect(dom(harness).querySelector("zx-account-detail-page")).not.toBeNull();
            expect(document.title).toBe("Detalle de cuenta · Zaldeo");
            await harness.navigateByUrl("/cuentas/abc/editar", ShellComponent);
            expect(router.url).toBe("/cuentas/abc(modal:cuenta/abc/editar)");
            expect(dom(harness).querySelector("zx-account-detail-page")).not.toBeNull();
            expect(document.title).toBe("Detalle de cuenta · Zaldeo");
        });

        it("el enlace anterior conserva la query al abrir el modal", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cuentas/nueva?x=1", ShellComponent);
            expect(router.url).toBe("/cuentas(modal:cuenta/nueva)?x=1");
        });

        it("las rutas auxiliares del modal llevan writeAccessGuard y la guarda de salida con el tamaño y la altura de cada formulario", async () => {
            const aux = (routes.find((route) => route.path === "")?.children ?? []).filter(
                (route) => route.outlet === "modal" && route.path?.startsWith("cuenta/"),
            );
            expect(aux.map((route) => route.path)).toEqual(["cuenta/nueva", "cuenta/:id/editar"]);
            for (const route of aux) {
                expect(route.canActivate).toEqual([writeAccessGuard]);
                expect(route.canDeactivate).toEqual([modalLeaveGuard]);
                expect(route.component).toBeUndefined();
                expect(await (route.loadComponent as () => Promise<unknown>)()).toBe(ModalRouteHostComponent);
            }
            expect(aux[0]?.data?.["modal"]).toMatchObject({ size: "xl" });
            expect(aux[1]?.data?.["modal"]).toMatchObject({ size: "xl" });
        });

        it("sin origen (enlace directo) el modal abre sobre Inicio", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/(modal:cuenta/nueva)", ShellComponent);
            expect(router.url).toBe("/(modal:cuenta/nueva)");
            expect(dom(harness).querySelector("zx-dashboard-page")).not.toBeNull();
            expect(dom(harness).querySelector("zx-modal-route-host")).not.toBeNull();
        });

        it("un modal abierto no cambia la sección activa de la cabecera", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cuentas(modal:cuenta/nueva)", ShellComponent);
            const link = dom(harness).querySelector('zx-top-nav a[href^="/cuentas"]');
            expect(link?.getAttribute("aria-current")).toBe("page");
            expect(link?.textContent).toContain("Cuentas");
        });

        it.each(["/cuentas/nueva", "/cuentas/abc/editar", "/cuentas(modal:cuenta/nueva)"])(
            "un lector que abre %s vuelve a /cuentas sin modal",
            async (url) => {
                const router = setup("authenticated", "READER");
                const harness = await RouterTestingHarness.create();
                await harness.navigateByUrl(url, ShellComponent);
                expect(router.url).toBe("/cuentas");
                expect(dom(harness).querySelector("zx-accounts-page")).not.toBeNull();
            },
        );

        it("sin sesión, /cuentas lleva a /acceso conservando el retorno", async () => {
            const router = setup("anonymous");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cuentas/nueva");
            expect(router.url).toBe("/acceso?retorno=%2Fcuentas%2Fnueva");
        });
    });

    describe("pagos recurrentes", () => {
        const ID = "7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c01";

        it("los enlaces anteriores nuevo, :id/editar y :id/confirmar solo redirigen al modal: exigen escritura y no tienen página propia", async () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const entry = children.find((route) => route.path === "pagos-recurrentes");
            const module = (await (entry?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(module.map((route) => route.path)).toEqual(["", "nuevo", ":id", ":id/editar", ":id/confirmar"]);
            for (const route of module.filter((item) =>
                ["nuevo", ":id/editar", ":id/confirmar"].includes(item.path ?? ""),
            )) {
                expect(route.component).toBeUndefined();
                expect(route.canActivate).toHaveLength(2);
                expect(route.canActivate?.[0]).toBe(writeAccessGuard);
                expect(route.canDeactivate).toBeUndefined();
            }
        });

        it("las rutas auxiliares del pago recurrente llevan writeAccessGuard, la guarda de salida y el formulario de 2xl con su texto de descarte", async () => {
            const aux = (routes.find((route) => route.path === "")?.children ?? []).filter(
                (route) => route.outlet === "modal" && route.path?.startsWith("pago-recurrente/") === true,
            );
            expect(aux.map((route) => route.path)).toEqual([
                "pago-recurrente/nuevo",
                "pago-recurrente/:id/editar",
                "pago-recurrente/:id/confirmar",
            ]);
            for (const route of aux) {
                expect(route.canActivate).toEqual([writeAccessGuard]);
                expect(route.canDeactivate).toEqual([modalLeaveGuard]);
                expect(await (route.loadComponent as () => Promise<unknown>)()).toBe(ModalRouteHostComponent);
                expect(route.data?.["modal"]).toMatchObject({
                    size: "2xl",
                    discard: { discardTitle: "¿Descartar los cambios?", discardCancel: "Seguir editando" },
                });
            }
        });

        it("/pagos-recurrentes/nuevo abre el modal sobre la lista", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/pagos-recurrentes/nuevo", ShellComponent);
            expect(router.url).toBe("/pagos-recurrentes(modal:pago-recurrente/nuevo)");
            expect(dom(harness).querySelector("zx-recurring-list-page")).not.toBeNull();
            expect(dom(harness).querySelector("zx-modal-route-host")).not.toBeNull();
            await vi.waitFor(async () => {
                await settleModal();
                expect(document.querySelector("zx-recurring-form-dialog")).not.toBeNull();
            });
        });

        it("/pagos-recurrentes/:id/editar abre el modal sobre el detalle", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl(`/pagos-recurrentes/${ID}/editar`, ShellComponent);
            expect(router.url).toBe(`/pagos-recurrentes/${ID}(modal:pago-recurrente/${ID}/editar)`);
            expect(dom(harness).querySelector("zx-recurring-detail-page")).not.toBeNull();
        });

        it.each([
            ["", `/pagos-recurrentes/${ID}`],
            ["&origen=detalle", `/pagos-recurrentes/${ID}`],
            ["&origen=pagos", "/pagos-recurrentes"],
            ["&origen=inicio", "/"],
            ["&origen=calendario", "/pagos-recurrentes?vista=calendario&mes=2026-12"],
        ])(
            "/confirmar con `ocurrencia` y %s pone de fondo %s y la ocurrencia en la matriz",
            async (origin, background) => {
                const router = setup("authenticated");
                const harness = await RouterTestingHarness.create();
                await harness.navigateByUrl(
                    `/pagos-recurrentes/${ID}/confirmar?ocurrencia=2026-12-19${origin}`,
                    ShellComponent,
                );
                const [path, query = ""] = background.split("?");
                expect(router.url).toBe(
                    `${path}(modal:pago-recurrente/${ID}/confirmar;ocurrencia=2026-12-19)${query === "" ? "" : `?${query}`}`,
                );
            },
        );

        it.each([
            "/pagos-recurrentes/nuevo",
            `/pagos-recurrentes/${ID}/editar`,
            `/pagos-recurrentes/${ID}/confirmar`,
            "/pagos-recurrentes(modal:pago-recurrente/nuevo)",
        ])("un lector que abre %s vuelve a /cuentas sin modal", async (url) => {
            const router = setup("authenticated", "READER");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl(url, ShellComponent);
            expect(router.url).toBe("/cuentas");
            expect(dom(harness).querySelector("zx-modal-route-host")).toBeNull();
        });

        it("sin origen (enlace directo) el modal de confirmar abre sobre Inicio", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl(
                `/(modal:pago-recurrente/${ID}/confirmar;ocurrencia=2026-12-19)`,
                ShellComponent,
            );
            expect(router.url).toBe(`/(modal:pago-recurrente/${ID}/confirmar;ocurrencia=2026-12-19)`);
            expect(dom(harness).querySelector("zx-dashboard-page")).not.toBeNull();
            expect(dom(harness).querySelector("zx-modal-route-host")).not.toBeNull();
        });

        it("el modal abierto no cambia la sección activa de la cabecera", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/pagos-recurrentes(modal:pago-recurrente/nuevo)", ShellComponent);
            expect(navEntry(harness, "/pagos-recurrentes")?.getAttribute("aria-current")).toBe("page");
        });
    });

    describe("movimientos", () => {
        it("los enlaces anteriores nuevo y :movementId/editar solo redirigen al modal: exigen escritura y no tienen página propia", async () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((route) => route.path === "movimientos");
            expect(index).toBeGreaterThan(-1);
            expect(index).toBeLessThan(children.findIndex((route) => route.path === "**"));
            const module = (await (children[index]?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(module.map((route) => route.path)).toEqual(["", "nuevo", ":movementId/editar"]);
            for (const route of module.slice(1)) {
                expect(route.component).toBeUndefined();
                expect(route.canActivate).toHaveLength(2);
                expect(route.canActivate?.[0]).toBe(writeAccessGuard);
                expect(route.canDeactivate).toBeUndefined();
            }
        });

        it("las rutas auxiliares del movimiento llevan writeAccessGuard, la guarda de salida y el formulario de 2xl sin altura fija", async () => {
            const aux = (routes.find((route) => route.path === "")?.children ?? []).filter(
                (route) => route.outlet === "modal" && route.path?.startsWith("movimiento/") === true,
            );
            expect(aux.map((route) => route.path)).toEqual(["movimiento/nuevo", "movimiento/:id/editar"]);
            for (const route of aux) {
                expect(route.canActivate).toEqual([writeAccessGuard]);
                expect(route.canDeactivate).toEqual([modalLeaveGuard]);
                expect(await (route.loadComponent as () => Promise<unknown>)()).toBe(ModalRouteHostComponent);
                const data = route.data?.["modal"] as { size: string; tall?: boolean };
                expect(data.size).toBe("2xl");
                expect(data.tall).toBeUndefined();
                expect(route.data?.["modal"]).toMatchObject({
                    discard: { discardTitle: "¿Descartar el movimiento?", discardCancel: "Seguir editando" },
                });
            }
        });

        it("el enlace anterior /movimientos/nuevo abre el modal sobre la lista y la ruta no tiene página propia", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/movimientos/nuevo", ShellComponent);
            expect(router.url).toBe("/movimientos(modal:movimiento/nuevo)");
            expect(dom(harness).querySelector("zx-all-movements-page")).not.toBeNull();
            expect(dom(harness).querySelector("zx-modal-route-host")).not.toBeNull();
            expect(document.title).toBe("Movimientos · Zaldeo");
            await vi.waitFor(async () => {
                await settleModal();
                expect(document.querySelector("zx-movement-form-dialog")).not.toBeNull();
            });
        });

        it("`cuenta` y `tipo` pasan a parámetros de matriz y la cuenta pasa a ser el fondo", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/movimientos/nuevo?cuenta=abc&tipo=TRANSFERENCIA", ShellComponent);
            expect(router.url).toBe("/cuentas/abc(modal:movimiento/nuevo;cuenta=abc;tipo=TRANSFERENCIA)");
            expect(dom(harness).querySelector("zx-account-detail-page")).not.toBeNull();
        });

        it("`origen=inicio` deja Inicio de fondo y `origen=movimientos` traduce `volver` a la query de la lista", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/movimientos/nuevo?origen=inicio", ShellComponent);
            expect(router.url).toBe("/(modal:movimiento/nuevo)");
            expect(dom(harness).querySelector("zx-dashboard-page")).not.toBeNull();
            await harness.navigateByUrl(
                "/movimientos/nuevo?origen=movimientos&volver=tipo%3DEGRESO%26pagina%3D2",
                ShellComponent,
            );
            expect(router.url).toBe("/movimientos(modal:movimiento/nuevo)?tipo=EGRESO&pagina=2");
        });

        it("el enlace anterior /movimientos/:id/editar conserva la cuenta como parámetro de matriz", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/movimientos/m1/editar?cuenta=abc", ShellComponent);
            expect(router.url).toBe("/cuentas/abc(modal:movimiento/m1/editar;cuenta=abc)");
        });

        it.each(["/movimientos/nuevo", "/movimientos/m1/editar?cuenta=abc", "/movimientos(modal:movimiento/nuevo)"])(
            "un lector que abre %s vuelve a /cuentas sin modal",
            async (url) => {
                const router = setup("authenticated", "READER");
                const harness = await RouterTestingHarness.create();
                await harness.navigateByUrl(url, ShellComponent);
                expect(router.url).toBe("/cuentas");
                expect(dom(harness).querySelector("zx-modal-route-host")).toBeNull();
            },
        );

        it("sin origen (enlace directo) el modal de movimiento abre sobre Inicio", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/(modal:movimiento/nuevo)", ShellComponent);
            expect(router.url).toBe("/(modal:movimiento/nuevo)");
            expect(dom(harness).querySelector("zx-dashboard-page")).not.toBeNull();
            expect(dom(harness).querySelector("zx-modal-route-host")).not.toBeNull();
        });

        it("el catálogo de navegación incluye «Movimientos» y el modal no cambia la sección activa", async () => {
            const item = NAV_ITEMS.find((entry) => entry.path === "movimientos");
            expect(item?.label).toBe("Movimientos");
            expect(NAV_ITEMS.some((entry) => entry.path.startsWith("movimientos/"))).toBe(false);
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/movimientos(modal:movimiento/nuevo)", ShellComponent);
            expect(navEntry(harness, "/movimientos")?.getAttribute("aria-current")).toBe("page");
        });

        it("/movimientos existe como hoja sin writeAccessGuard, con título y la página global", async () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const entry = children.find((route) => route.path === "movimientos");
            const module = (await (entry?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            const list = module.find((route) => route.path === "");
            expect(list?.title).toBe("Movimientos · Zaldeo");
            expect(list?.canActivate).toBeUndefined();
            expect(list?.component).toBe(AllMovementsPageComponent);
        });

        it.each<GlobalRole>(["MEMBER", "READER"])(
            "con sesión (%s) /movimientos carga la página con su título y «Movimientos» activo",
            async (role) => {
                setup("authenticated", role);
                const harness = await RouterTestingHarness.create();
                await harness.navigateByUrl("/movimientos", ShellComponent);
                expect(dom(harness).querySelector("zx-shell main#contenido zx-all-movements-page")).not.toBeNull();
                expect(document.title).toBe("Movimientos · Zaldeo");
                const link = navEntry(harness, "/movimientos");
                expect(link?.getAttribute("aria-current")).toBe("page");
            },
        );

        it("sin sesión, /movimientos lleva a /acceso conservando el retorno", async () => {
            const router = setup("anonymous");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/movimientos?tipo=EGRESO");
            expect(router.url).toBe("/acceso?retorno=%2Fmovimientos%3Ftipo%3DEGRESO");
        });

        it("sin sesión, /movimientos/nuevo lleva a /acceso conservando el retorno", async () => {
            const router = setup("anonymous");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/movimientos/nuevo?cuenta=abc");
            expect(router.url).toBe("/acceso?retorno=%2Fmovimientos%2Fnuevo%3Fcuenta%3Dabc");
        });
    });

    describe("tarjetas", () => {
        it("tarjetas existe antes de ** con carga diferida", () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((route) => route.path === "tarjetas");
            expect(index).toBeGreaterThan(-1);
            expect(index).toBeLessThan(children.findIndex((route) => route.path === "**"));
            expect(children[index]?.loadChildren).toBeTypeOf("function");
        });

        it("el enlace anterior `nueva` exige escritura y redirige al modal; no tiene página propia", async () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const entry = children.find((route) => route.path === "tarjetas");
            const module = (await (entry?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            const create = module.find((route) => route.path === "nueva");
            expect(create?.canActivate).toHaveLength(2);
            expect(create?.canActivate?.[0]).toBe(writeAccessGuard);
            expect(create?.component).toBeUndefined();
            expect(create?.canDeactivate).toBeUndefined();
        });

        it("las rutas auxiliares de la compra llevan writeAccessGuard, la guarda de salida y el formulario alto de 2xl", async () => {
            const aux = (routes.find((route) => route.path === "")?.children ?? []).filter(
                (route) => route.outlet === "modal" && route.path?.includes("compra") === true,
            );
            expect(aux.map((route) => route.path)).toEqual([
                "tarjeta/:id/nueva-compra",
                "compras/nueva",
                "compras/:id/editar",
            ]);
            for (const route of aux) {
                expect(route.canActivate).toEqual([writeAccessGuard]);
                expect(route.canDeactivate).toEqual([modalLeaveGuard]);
                expect(await (route.loadComponent as () => Promise<unknown>)()).toBe(ModalRouteHostComponent);
                expect(route.data?.["modal"]).toMatchObject({ size: "2xl" });
            }
        });

        it("el catálogo no cambia y «Tarjetas y plazos» apunta a la pestaña de plazos, sin colgar de la cabecera", async () => {
            const cards = NAV_ITEMS.find((item) => item.id === "cards");
            expect(cards).toMatchObject({ path: "movimientos", zone: "sheet", also: ["tarjetas"] });
            expect(NAV_ITEMS).toHaveLength(23);
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(dom(harness).querySelector("zx-top-nav a[href='/tarjetas']")).toBeNull();
            await harness.navigateByUrl("/tarjetas/abc", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-installment-detail-page")).not.toBeNull();
            expect(document.title).toBe("Compra a plazos · Zaldeo");
        });

        it("con sesión /tarjetas redirige a la pestaña de plazos de /movimientos", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/tarjetas", ShellComponent);
            expect(router.url).toBe("/movimientos?vista=plazos");
        });

        it("el enlace anterior /tarjetas/nueva?cuenta=abc abre el modal de esa tarjeta sobre la pestaña de plazos", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/tarjetas/nueva?cuenta=abc", ShellComponent);
            expect(router.url).toBe("/movimientos(modal:tarjeta/abc/nueva-compra)?vista=plazos");
            expect(dom(harness).querySelector("zx-modal-route-host")).not.toBeNull();
        });

        it("sin cuenta, /tarjetas/nueva abre el modal con la lista de tarjetas", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/tarjetas/nueva", ShellComponent);
            expect(router.url).toBe("/movimientos(modal:compras/nueva)?vista=plazos");
        });

        it("un enlace anterior /tarjetas(modal:…) conserva el modal al redirigir", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/tarjetas(modal:compras/nueva)", ShellComponent);
            expect(router.url).toBe("/movimientos(modal:compras/nueva)?vista=plazos");
        });

        it("un lector que abre /tarjetas/nueva vuelve a /cuentas", async () => {
            const router = setup("authenticated", "READER");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/tarjetas/nueva", ShellComponent);
            expect(router.url).toBe("/cuentas");
            expect(dom(harness).querySelector("zx-modal-route-host")).toBeNull();
        });

        it("sin sesión, /tarjetas lleva a /acceso conservando el retorno", async () => {
            const router = setup("anonymous");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/tarjetas?estado=todas");
            expect(router.url).toBe("/acceso?retorno=%2Ftarjetas%3Festado%3Dtodas");
        });
    });

    describe("cortes", () => {
        it("cortes existe antes de ** con carga diferida y trae la lista, la redirección del ciclo y el enlace anterior de pago", async () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((route) => route.path === "cortes");
            expect(index).toBeGreaterThan(-1);
            expect(index).toBeLessThan(children.findIndex((route) => route.path === "**"));
            expect(children[index]?.loadChildren).toBeTypeOf("function");
            const module = (await (children[index]?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(module.map((route) => route.path)).toEqual(["", ":id/pagar", ":id"]);
            expect(module[0]?.title).toBe("Cortes y pagos de tarjeta · Zaldeo");
            expect(module[1]?.component).toBeUndefined();
            expect(module[1]?.canActivate).toHaveLength(2);
            expect(module[1]?.canActivate?.[0]).toBe(writeAccessGuard);
            expect(module[1]?.canDeactivate).toBeUndefined();
            expect(module[2]?.redirectTo).toBeTypeOf("function");
            expect(module[0]?.canActivate).toBeUndefined();
            expect(module[2]?.canActivate).toBeUndefined();
        });

        it("las rutas auxiliares del pago llevan writeAccessGuard, la guarda de salida y el formulario de 2xl con altura automática", async () => {
            const aux = (routes.find((route) => route.path === "")?.children ?? []).filter(
                (route) => route.outlet === "modal" && route.path?.endsWith("pagar") === true,
            );
            expect(aux.map((route) => route.path)).toEqual(["tarjeta/:id/pagar"]);
            for (const route of aux) {
                expect(route.canActivate).toEqual([writeAccessGuard]);
                expect(route.canDeactivate).toEqual([modalLeaveGuard]);
                expect(await (route.loadComponent as () => Promise<unknown>)()).toBe(ModalRouteHostComponent);
                const data = route.data?.["modal"] as { size: string };
                expect(data.size).toBe("2xl");
                expect(route.data?.["modal"]).toMatchObject({
                    discard: { discardTitle: "¿Descartar el pago?", discardCancel: "Seguir editando" },
                });
            }
        });

        it("el catálogo tiene 21, «Pagos» lleva a /cortes y «Cuentas» queda activa en /cortes/abc/pagar", async () => {
            expect(NAV_ITEMS.filter((item) => item.path === "cortes")).toHaveLength(1);
            expect(NAV_ITEMS).toHaveLength(23);
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(navEntry(harness, "/cortes")?.textContent).toContain("Pagos");
            await harness.navigateByUrl("/cortes/abc/pagar", ShellComponent);
            const current = dom(harness).querySelector("zx-top-nav a[aria-current='page']");
            expect(current?.textContent).toContain("Cuentas");
        });

        it("con sesión /cortes carga su pantalla dentro del shell con su título", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cortes", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-cutoffs-page")).not.toBeNull();
            expect(document.title).toBe("Cortes y pagos de tarjeta · Zaldeo");
            expect(navEntry(harness, "/cortes")?.getAttribute("aria-current")).toBe("page");
        });

        it("/cortes/abc redirige a /cuentas/abc conservando corte, vista y página", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cortes/abc?corte=2026-11-15&vista=pagos&pagina=2", ShellComponent);
            expect(router.url).toBe("/cuentas/abc?corte=2026-11-15&vista=pagos&pagina=2");
        });

        it("el enlace anterior /cortes/abc/pagar abre el modal de pago sobre el detalle de la tarjeta", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cortes/abc/pagar", ShellComponent);
            expect(router.url).toBe("/cuentas/abc(modal:tarjeta/abc/pagar)");
            expect(dom(harness).querySelector("zx-modal-route-host")).not.toBeNull();
        });

        it("con origen=inicio el modal de pago queda sobre Inicio y el parámetro origen no sobrevive", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cortes/abc/pagar?origen=inicio&vista=pagos", ShellComponent);
            expect(router.url).toBe("/(modal:tarjeta/abc/pagar)?vista=pagos");
            expect(dom(harness).querySelector("zx-dashboard-page")).not.toBeNull();
        });

        it("un lector que abre /cortes/abc/pagar vuelve a /cuentas y no ve el modal", async () => {
            const router = setup("authenticated", "READER");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cortes/abc/pagar", ShellComponent);
            expect(router.url).toBe("/cuentas");
            expect(dom(harness).querySelector("zx-modal-route-host")).toBeNull();
        });

        it("sin sesión, /cortes/abc lleva a /acceso con el retorno ya en /cuentas/abc y su consulta", async () => {
            const router = setup("anonymous");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cortes/abc?vista=pagos");
            expect(router.url).toBe("/acceso?retorno=%2Fcuentas%2Fabc%3Fvista%3Dpagos");
        });
    });

    describe("grupo", () => {
        it("existe antes de ** con carga diferida y trae las siete rutas en orden con sus títulos y guardas", async () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((route) => route.path === "grupo" && route.outlet === undefined);
            expect(index).toBeGreaterThan(-1);
            expect(index).toBeLessThan(children.findIndex((route) => route.path === "**"));
            expect(children[index]?.loadChildren).toBeTypeOf("function");
            const module = (await (children[index]?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(module.map((route) => route.path)).toEqual([
                "",
                "nuevo",
                ":id",
                ":id/ajustes",
                ":id/editar",
                ":id/invitar",
                ":id/miembros/nuevo",
            ]);
            expect(module.map((route) => route.title)).toEqual([
                "Grupo familiar · Zaldeo",
                undefined,
                "Panel del grupo · Zaldeo",
                "Detalle del grupo · Zaldeo",
                undefined,
                undefined,
                undefined,
            ]);
            for (const route of module.filter((item) =>
                ["nuevo", ":id/editar", ":id/invitar", ":id/miembros/nuevo"].includes(item.path ?? ""),
            )) {
                expect(route.component).toBeUndefined();
                expect(route.canActivate).toHaveLength(1);
            }
        });

        it("las rutas auxiliares de grupo e invitación cuelgan de un prefijo diferido de la salida «modal» con la guarda de salida", async () => {
            const prefix = (routes.find((route) => route.path === "")?.children ?? []).find(
                (route) => route.outlet === "modal" && route.path === "grupo",
            );
            expect(prefix?.loadChildren).toBeTypeOf("function");
            expect(prefix?.component).toBeUndefined();
            const children = (await (prefix?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(children.map((route) => route.path)).toEqual([
                "nuevo",
                ":id/editar",
                ":id/invitar",
                ":id/miembros/nuevo",
            ]);
            expect(children[3]?.redirectTo).toBe(":id/invitar");
            expect(children[0]?.canActivate).toEqual([groupCreateGuard]);
            expect(children[1]?.canActivate).toBeUndefined();
            expect(children[2]?.canActivate).toBeUndefined();
            for (const route of children.slice(0, 3)) {
                expect(route.canDeactivate).toEqual([modalLeaveGuard]);
                expect(await (route.loadComponent as () => Promise<unknown>)()).toBe(ModalRouteHostComponent);
            }
            expect(children.slice(0, 3).map((route) => (route.data?.["modal"] as { size: string }).size)).toEqual([
                "xl",
                "xl",
                "lg",
            ]);
        });

        it("el enlace anterior /grupo/nuevo abre el alta como modal sobre la lista", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/grupo/nuevo", ShellComponent);
            expect(router.url).toBe("/grupo(modal:grupo/nuevo)");
            expect(dom(harness).querySelector("zx-groups-list-page")).not.toBeNull();
            expect(dom(harness).querySelector("zx-modal-route-host")).not.toBeNull();
            expect(document.title).toBe("Grupo familiar · Zaldeo");
            await vi.waitFor(async () => {
                await settleModal();
                expect(document.querySelector("zx-group-form-dialog")).not.toBeNull();
            });
        });

        it("los enlaces /grupo/:id/editar, /grupo/:id/invitar y el anterior /grupo/:id/miembros/nuevo abren el modal sobre los ajustes", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/grupo/abc/editar?x=1", ShellComponent);
            expect(router.url).toBe("/grupo/abc/ajustes(modal:grupo/abc/editar)?x=1");
            expect(dom(harness).querySelector("zx-group-detail-page")).not.toBeNull();
            await harness.navigateByUrl("/grupo/abc/miembros/nuevo", ShellComponent);
            expect(router.url).toBe("/grupo/abc/ajustes(modal:grupo/abc/invitar)");
            expect(dom(harness).querySelector("zx-group-detail-page")).not.toBeNull();
            await vi.waitFor(async () => {
                await settleModal();
                expect(document.querySelector("zx-invite-dialog")).not.toBeNull();
            });
        });

        it("/invitacion no tiene guarda, cuelga fuera del shell y lleva su título", () => {
            const route = routes.find((item) => item.path === "invitacion");
            expect(route?.title).toBe("Invitación · Zaldeo");
            expect(route?.canActivate).toBeUndefined();
            expect(routes.findIndex((item) => item.path === "invitacion")).toBeLessThan(
                routes.findIndex((item) => item.path === ""),
            );
        });

        it("el prefijo «unirme» de la salida «modal» es diferido y abre el modal de unirse", async () => {
            const prefix = (routes.find((route) => route.path === "")?.children ?? []).find(
                (route) => route.outlet === "modal" && route.path === "unirme",
            );
            const children = (await (prefix?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            const modal = children[0]?.data?.["modal"] as { load: () => Promise<{ name: string }> };
            expect((await modal.load()).name).toContain("JoinDialogComponent");
        });

        it("sin origen (enlace directo) el modal de grupo abre sobre Inicio", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/(modal:grupo/nuevo)", ShellComponent);
            expect(router.url).toBe("/(modal:grupo/nuevo)");
            expect(dom(harness).querySelector("zx-dashboard-page")).not.toBeNull();
            expect(dom(harness).querySelector("zx-modal-route-host")).not.toBeNull();
        });

        it("«Hogar» queda activo en /grupo/abc/miembros/nuevo", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(navEntry(harness, "/grupo")?.textContent).toContain("Hogar");
            await harness.navigateByUrl("/grupo/abc/invitar", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-group-detail-page")).not.toBeNull();
            expect(document.title).toBe("Detalle del grupo · Zaldeo");
            expect(navEntry(harness, "/grupo")?.getAttribute("aria-current")).toBe("page");
        });

        it.each(["/grupo/nuevo", "/grupo(modal:grupo/nuevo)"])(
            "un lector global que abre %s vuelve a /grupo sin modal",
            async (url) => {
                const router = setup("authenticated", "READER");
                const harness = await RouterTestingHarness.create();
                await harness.navigateByUrl(url, ShellComponent);
                expect(router.url).toBe("/grupo");
                expect(dom(harness).querySelector("zx-modal-route-host")).toBeNull();
            },
        );

        it("sin sesión, /grupo lleva a /acceso conservando el retorno", async () => {
            const router = setup("anonymous");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/grupo?pagina=2");
            expect(router.url).toBe("/acceso?retorno=%2Fgrupo%3Fpagina%3D2");
        });
    });

    describe("gastos-grupo", () => {
        it("existe antes de ** con carga diferida y trae las cuatro rutas en orden con sus títulos y guardas", async () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((route) => route.path === "gastos-grupo");
            expect(index).toBeGreaterThan(-1);
            expect(index).toBeLessThan(children.findIndex((route) => route.path === "**"));
            expect(children[index]?.loadChildren).toBeTypeOf("function");
            const module = (await (children[index]?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(module.map((route) => route.path)).toEqual(["", "nuevo", ":id/editar", ":id"]);
            expect(module.map((route) => route.title)).toEqual([
                "Gastos del grupo · Zaldeo",
                undefined,
                undefined,
                "Detalle del gasto · Zaldeo",
            ]);
            expect(module.filter((route) => route.canActivate !== undefined).map((route) => route.path)).toEqual([
                "nuevo",
                ":id/editar",
            ]);
            expect(module.filter((route) => route.component === undefined).map((route) => route.path)).toEqual([
                "nuevo",
                ":id/editar",
            ]);
        });

        it("las rutas auxiliares del gasto cuelgan de un prefijo diferido con las guardas de rol, la guarda de salida y el tamaño 2xl", async () => {
            const prefix = (routes.find((route) => route.path === "")?.children ?? []).find(
                (route) => route.outlet === "modal" && route.path === "gasto-grupo",
            );
            expect(prefix?.loadChildren).toBeTypeOf("function");
            const children = (await (prefix?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(children.map((route) => route.path)).toEqual(["nuevo", ":id/editar"]);
            expect(children[0]?.canActivate).toEqual([expenseCreateGuard]);
            expect(children[1]?.canActivate).toEqual([expenseEditGuard]);
            for (const route of children) {
                expect(route.canDeactivate).toEqual([modalLeaveGuard]);
                expect(await (route.loadComponent as () => Promise<unknown>)()).toBe(ModalRouteHostComponent);
                expect(route.data?.["modal"]).toMatchObject({ size: "2xl" });
            }
        });

        it("el enlace anterior /gastos-grupo/nuevo abre el alta como modal sobre la lista y conserva la consulta", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/gastos-grupo/nuevo?mes=2026-11", ShellComponent);
            expect(router.url).toBe("/gastos-grupo(modal:gasto-grupo/nuevo)?mes=2026-11");
            expect(dom(harness).querySelector("zx-expenses-list-page")).not.toBeNull();
            expect(dom(harness).querySelector("zx-modal-route-host")).not.toBeNull();
            await vi.waitFor(async () => {
                await settleModal();
                expect(document.querySelector("zx-expense-form-dialog")).not.toBeNull();
            });
        });

        it("el enlace anterior /gastos-grupo/:id/editar abre el modal sobre el detalle del gasto", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/gastos-grupo/abc/editar", ShellComponent);
            expect(router.url).toBe("/gastos-grupo/abc(modal:gasto-grupo/abc/editar)");
            expect(dom(harness).querySelector("zx-expense-detail-page")).not.toBeNull();
            expect(document.title).toBe("Detalle del gasto · Zaldeo");
        });

        it.each([
            ["/gastos-grupo(modal:gasto-grupo/nuevo)", "/gastos-grupo"],
            ["/gastos-grupo/abc(modal:gasto-grupo/abc/editar)", "/gastos-grupo/abc"],
        ])("un lector global que abre %s vuelve a %s sin modal", async (url, expected) => {
            const router = setup("authenticated", "READER");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl(url, ShellComponent);
            expect(router.url).toBe(expected);
            expect(dom(harness).querySelector("zx-modal-route-host")).toBeNull();
        });
        it("«Hogar» queda activo en /gastos-grupo/abc", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(navEntry(harness, "/gastos-grupo")?.textContent).toContain("Hogar");
            await harness.navigateByUrl("/gastos-grupo/abc", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-expense-detail-page")).not.toBeNull();
            expect(document.title).toBe("Detalle del gasto · Zaldeo");
            expect(navEntry(harness, "/gastos-grupo")?.getAttribute("aria-current")).toBe("page");
        });

        it("un lector global que abre /gastos-grupo/nuevo vuelve a /gastos-grupo", async () => {
            const router = setup("authenticated", "READER");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/gastos-grupo/nuevo", ShellComponent);
            expect(router.url).toBe("/gastos-grupo");
            expect(dom(harness).querySelector("zx-modal-route-host")).toBeNull();
        });

        it("sin sesión, /gastos-grupo lleva a /acceso conservando el retorno", async () => {
            const router = setup("anonymous");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/gastos-grupo?mes=2026-11");
            expect(router.url).toBe("/acceso?retorno=%2Fgastos-grupo%3Fmes%3D2026-11");
        });
    });

    describe("balances", () => {
        it("existe antes de ** con carga diferida y trae el marco con sus dos hijos y el comodín", async () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((route) => route.path === "balances");
            expect(index).toBeGreaterThan(-1);
            expect(index).toBeLessThan(children.findIndex((route) => route.path === "**"));
            expect(children[index]?.loadChildren).toBeTypeOf("function");
            const module = (await (children[index]?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(module).toHaveLength(1);
            expect(module[0]?.children?.map((route) => route.path)).toEqual(["", "mi-parte", "**"]);
        });

        it("«Hogar» queda activo en /balances/mi-parte", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(navEntry(harness, "/balances")?.textContent).toContain("Hogar");
            await harness.navigateByUrl("/balances/mi-parte", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-balances-layout")).not.toBeNull();
            expect(document.title).toBe("Mi parte · Zaldeo");
            expect(navEntry(harness, "/balances")?.getAttribute("aria-current")).toBe("page");
            await harness.navigateByUrl("/balances", ShellComponent);
            expect(document.title).toBe("Balances y plan · Zaldeo");
        });

        it("sin sesión, /balances/mi-parte lleva a /acceso conservando el retorno", async () => {
            const router = setup("anonymous");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/balances/mi-parte?origen=PAYMENT");
            expect(router.url).toBe("/acceso?retorno=%2Fbalances%2Fmi-parte%3Forigen%3DPAYMENT");
        });
    });

    describe("pagos-recurrentes", () => {
        it("existe antes de ** con carga diferida y trae las cinco rutas en orden, con títulos y guardas", async () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((route) => route.path === "pagos-recurrentes");
            expect(index).toBeGreaterThan(-1);
            expect(index).toBeLessThan(children.findIndex((route) => route.path === "**"));
            expect(children[index]?.loadChildren).toBeTypeOf("function");
            const module = (await (children[index]?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(module.map((route) => route.path)).toEqual(["", "nuevo", ":id", ":id/editar", ":id/confirmar"]);
            expect(module.map((route) => route.title)).toEqual([
                "Pagos recurrentes · Zaldeo",
                undefined,
                "Pago recurrente · Zaldeo",
                undefined,
                undefined,
            ]);
            expect(module.filter((route) => route.canActivate !== undefined).map((route) => route.path)).toEqual([
                "nuevo",
                ":id/editar",
                ":id/confirmar",
            ]);
        });

        it("«Pagos» queda activo en /pagos-recurrentes/abc/confirmar", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(navEntry(harness, "/pagos-recurrentes")?.textContent).toContain("Pagos");
            await harness.navigateByUrl("/pagos-recurrentes/abc/confirmar", ShellComponent);
            expect(router.url).toBe("/pagos-recurrentes/abc(modal:pago-recurrente/abc/confirmar)");
            expect(document.title).toBe("Pago recurrente · Zaldeo");
            expect(navEntry(harness, "/pagos-recurrentes")?.getAttribute("aria-current")).toBe("page");
        });

        it("un lector que abre /pagos-recurrentes/nuevo termina en /cuentas", async () => {
            const router = setup("authenticated", "READER");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/pagos-recurrentes/nuevo", ShellComponent);
            expect(router.url).toBe("/cuentas");
            expect(dom(harness).querySelector("zx-recurring-form-dialog")).toBeNull();
        });

        it("sin sesión, /pagos-recurrentes lleva a /acceso conservando el retorno", async () => {
            const router = setup("anonymous");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/pagos-recurrentes?vista=calendario");
            expect(router.url).toBe("/acceso?retorno=%2Fpagos-recurrentes%3Fvista%3Dcalendario");
        });
    });

    describe("notificaciones y actividad", () => {
        it.each([
            ["notificaciones", ["", "**"]],
            ["actividad", ["", "**"]],
        ])("%s existe antes de ** con carga diferida y trae su pantalla y el comodín", async (path, expected) => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((route) => route.path === path && route.outlet === undefined);
            expect(index).toBeGreaterThan(-1);
            expect(index).toBeLessThan(children.findIndex((route) => route.path === "**"));
            expect(children[index]?.loadChildren).toBeTypeOf("function");
            const module = (await (children[index]?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(module.map((route) => route.path)).toEqual(expected);
        });

        it("«Actividad» trae su título y su pantalla; /notificaciones abre el modal sobre Inicio con sus valores", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/notificaciones?estado=sin-leer", ShellComponent);
            expect(router.url).toBe("/(modal:notificaciones;estado=sin-leer)");
            await harness.navigateByUrl("/actividad", ShellComponent);
            expect(document.title).toBe("Actividad · Zaldeo");
            expect(dom(harness).querySelector("zx-shell main#contenido zx-activity-page")).not.toBeNull();
        });

        it("«Notificaciones» y «Actividad» siguen en la hoja «Más»; la primera se abre como modal", () => {
            const sheetEntries = NAV_ITEMS.filter((item) => item.sheet !== undefined).map((item) => item.path);
            expect(sheetEntries).toEqual(expect.arrayContaining(["notificaciones", "actividad"]));
            expect(NAV_ITEMS.find((item) => item.id === "notifications")?.modal).toBe("notificaciones");
        });

        it("una ruta desconocida bajo cada pantalla vuelve a su raíz", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/notificaciones/zzz", ShellComponent);
            expect(router.url).toBe("/(modal:notificaciones)");
            await harness.navigateByUrl("/actividad/zzz", ShellComponent);
            expect(router.url).toBe("/actividad");
        });

        it.each(["/notificaciones?estado=sin-leer", "/actividad?tipo=gastos"])(
            "sin sesión, %s lleva a /acceso conservando el retorno",
            async (url) => {
                const router = setup("anonymous");
                const harness = await RouterTestingHarness.create();
                await harness.navigateByUrl(url);
                expect(router.url).toBe(`/acceso?retorno=${encodeURIComponent(url)}`);
            },
        );
    });
    describe("liquidaciones, deudas y contactos como modal", () => {
        const prefixes = [
            ["liquidacion", ["nueva"], "xl"],
            ["deuda-hogar", ["nueva"], "xl"],
            ["deuda-personal", ["nueva"], "2xl"],
            ["contacto", ["nuevo", ":id/editar", ":id/cobrar"], "lg"],
        ] as const;

        it.each(prefixes)(
            "el prefijo %s cuelga de la salida «modal» con carga diferida, la guarda de salida y el tamaño %s",
            async (path, expectedPaths, size) => {
                const prefix = (routes.find((route) => route.path === "")?.children ?? []).find(
                    (route) => route.outlet === "modal" && route.path === path,
                );
                expect(prefix?.loadChildren).toBeTypeOf("function");
                expect(prefix?.component).toBeUndefined();
                const children = (await (prefix?.loadChildren as () => Promise<{ default: Routes }>)()).default;
                expect(children.map((route) => route.path)).toEqual(expectedPaths);
                for (const route of children) {
                    expect(route.canActivate).toHaveLength(1);
                    expect(route.canDeactivate).toEqual([modalLeaveGuard]);
                    expect(await (route.loadComponent as () => Promise<unknown>)()).toBe(ModalRouteHostComponent);
                    expect(route.data?.["modal"]).toMatchObject({ size: route.path === ":id/cobrar" ? "2xl" : size });
                }
            },
        );

        const A = "a1000000-0000-4000-8000-000000000001";
        const B = "b2000000-0000-4000-8000-000000000002";
        it.each([
            [
                `/liquidaciones/nueva?de=${A}&a=${B}&monto=2500&modo=liquidacion`,
                `/liquidaciones(modal:liquidacion/nueva;de=${A};a=${B};monto=2500;modo=liquidacion)`,
            ],
            [`/deudas/nueva?gasto=${A}&deudor=${B}&x=1`, `/deudas(modal:deuda-hogar/nueva;gasto=${A};deudor=${B})?x=1`],
            ["/contactos/nueva", "/contactos(modal:contacto/nuevo)"],
            ["/contactos/nueva?volver=deuda", "/contactos(modal:contacto/nuevo;volver=deuda)"],
            [`/contactos/${A}/editar`, `/contactos/${A}(modal:contacto/${A}/editar)`],
            [
                `/contactos/deudas/nueva?persona=${A}&origen=movimiento&movimiento=${B}&cuenta=${A}`,
                `/contactos/deudas(modal:deuda-personal/nueva;persona=${A};origen=movimiento;movimiento=${B};cuenta=${A})`,
            ],
            ["/contactos/deudas/nueva", "/contactos/deudas(modal:deuda-personal/nueva)"],
        ])("el enlace anterior %s abre el modal sobre su origen: %s", async (url, expected) => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl(url, ShellComponent);
            expect(router.url).toBe(expected);
        });
    });

    describe("contactos", () => {
        it("el hijo contactos existe antes de ** y carga diferido", () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((child) => child.path === "contactos");
            expect(index).toBeGreaterThan(-1);
            expect(children[index]?.loadChildren).toBeTypeOf("function");
            expect(children[index + 1]?.path).toBe("prestamos");
        });

        it("con el hijo el menú ofrece «Contactos» (ruta /contactos) sin cambiar el catálogo y sin él no", () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const withChild = availableNavItems(
                NAV_ITEMS,
                children.map((child) => child.path),
            ).map((item) => item.label);
            expect(withChild).toContain("Contactos");
            expect(availableNavItems(NAV_ITEMS, ["", "perfil"]).map((item) => item.label)).not.toContain("Contactos");
            expect(NAV_ITEMS).toHaveLength(23);
        });
    });

    describe("prestamos e inversiones", () => {
        it("ambos hijos existen antes de ** y cargan diferido", () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const loans = children.findIndex((child) => child.path === "prestamos");
            expect(children[loans]?.loadChildren).toBeTypeOf("function");
            expect(children[loans + 1]?.path).toBe("inversiones");
            expect(children[loans + 1]?.loadChildren).toBeTypeOf("function");
            expect(children.slice(loans + 2, loans + 7).map((child) => child.path)).toEqual([
                "presupuestos",
                "reportes",
                "reportes-hogar",
                "categorias",
                "listas",
            ]);
            expect(children[loans + 7]?.path).toBe("novedades");
            expect(children[loans + 8]?.path).toBe("administracion");
            expect(children[loans + 9]?.path).toBe("**");
        });
    });

    describe("novedades", () => {
        it("la salida «modal» lleva «aviso» diferido, con el anfitrión y el diálogo del aviso (R2)", async () => {
            const prefix = (routes.find((route) => route.path === "")?.children ?? []).find(
                (route) => route.outlet === "modal" && route.path === "aviso",
            );
            const children = (await (prefix?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(children[0]?.canDeactivate).toEqual([modalLeaveGuard]);
            expect(await (children[0]?.loadComponent as () => Promise<unknown>)()).toBe(ModalRouteHostComponent);
            const modal = children[0]?.data?.["modal"] as { size: string; load: () => Promise<{ name: string }> };
            expect(modal.size).toBe("lg");
            expect((await modal.load()).name).toContain("NewsNoticeDialogComponent");
        });

        it.each<GlobalRole>(["SYSTEM_ADMIN", "MEMBER", "READER"])(
            "con sesión (%s) /novedades carga el historial con su título (R7)",
            async (role) => {
                setup("authenticated", role);
                const harness = await RouterTestingHarness.create();
                await harness.navigateByUrl("/novedades", ShellComponent);
                expect(dom(harness).querySelector("zx-shell main#contenido zx-news-page")).not.toBeNull();
                expect(document.title).toBe("Novedades · Zaldeo");
                const title = dom(harness).querySelector("[data-testid='header-title']");
                expect(title?.textContent.trim()).toBe("Novedades");
            },
        );
    });

    describe("administración", () => {
        it("el hijo administracion existe justo antes de ** y carga diferido", () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((child) => child.path === "administracion");
            expect(index).toBeGreaterThan(-1);
            expect(children[index]?.loadChildren).toBeTypeOf("function");
            expect(children[index + 1]?.path).toBe("**");
        });
    });
});
