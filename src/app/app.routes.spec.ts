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
import { modalLeaveGuard, ModalRouteHostComponent } from "@app/shared";
import { AllMovementsPageComponent } from "@app/features/accounts/movements/all-movements-page.component";
import { MovementFormPageComponent } from "@app/features/accounts/movements/movement-form-page.component";
import { unsavedMovementChangesGuard } from "@app/features/accounts/movements/movements.guards";
import { ADMIN_NAV_ITEM, availableNavItems, NAV_ITEMS } from "@app/features/shell/nav-items";
import { AccessPageComponent } from "@app/features/auth/access-page.component";
import { ShellComponent } from "@app/features/shell/shell.component";

const dom = (harness: RouterTestingHarness) => harness.fixture.nativeElement as HTMLElement;

const MENU_TITLES = { pagos: "Pagos", hogar: "Hogar", seguimiento: "Hogar" } as const;

// Destino de la cabecera: enlace directo o, si vive en un menú (cerrado), su disparador con el estado activo del menú.
function navEntry(
    harness: RouterTestingHarness,
    href: string,
): Pick<HTMLElement, "textContent" | "getAttribute"> | null {
    const root = dom(harness);
    const direct = root.querySelector<HTMLElement>(`zx-top-nav a[href='${href}']`);
    if (direct) {
        return direct;
    }
    const item = NAV_ITEMS.find((entry) => `/${entry.path}` === href);
    const title = item && item.zone in MENU_TITLES ? MENU_TITLES[item.zone as keyof typeof MENU_TITLES] : null;
    const trigger = [...root.querySelectorAll<HTMLElement>("zx-top-nav button")].find((button) =>
        button.textContent.includes(title ?? "\0"),
    );
    if (!item || !trigger) {
        return null;
    }
    return {
        textContent: item.label,
        getAttribute: (name: string) =>
            name === "aria-current" && trigger.getAttribute("aria-current") === "true" ? "page" : null,
    };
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
        user: signal({
            id: "1",
            email: "a@b.c",
            name: "Ana",
            role: "MEMBER",
            createdAt: "2026-12-01T00:00:00.000Z",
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
        const paths = children
            .map((child) => child.path)
            .filter((path): path is string => path !== undefined && path !== "**");
        const cataloged = [...NAV_ITEMS, ADMIN_NAV_ITEM].map((item) => item.path);
        expect(paths.filter((path) => !cataloged.includes(path))).toEqual([]);
        expect(cataloged.filter((path) => !paths.includes(path))).toEqual([]);
        for (const item of [...NAV_ITEMS, ADMIN_NAV_ITEM]) {
            expect(item.sheet !== undefined || item.tab === true, item.id).toBe(true);
        }
    });

    it("declara /acceso con carga diferida, guarda y título", () => {
        const access = routes.find((route) => route.path === "acceso");
        expect(access?.loadChildren).toBeTypeOf("function");
        expect(access?.canActivate).toEqual([anonymousGuard]);
        expect(access?.title).toBe("Acceso · Zephyrus");
    });

    it("el padre autenticado lleva authGuard y el shell diferido; sus hijos son inicio, perfil, cuentas, movimientos, tarjetas, cortes, pagos-recurrentes, grupo, gastos-grupo, balances, liquidaciones, deudas, notificaciones, actividad, personas, prestamos, inversiones, presupuestos, reportes, categorias, listas y ** al final", () => {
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
            "personas",
            "prestamos",
            "inversiones",
            "presupuestos",
            "reportes",
            "categorias",
            "listas",
            "administracion",
            "**",
        ]);
        expect(children[0]?.title).toBe("Inicio · Zephyrus");
        expect(children[0]?.pathMatch).toBe("full");
        expect(children[1]?.title).toBe("Perfil · Zephyrus");
        expect(children[2]?.title).toBe("Cuentas · Zephyrus");
        expect(children[2]?.loadChildren).toBeTypeOf("function");
        expect(children.at(-13)?.path).toBe("liquidaciones");
        expect(children.at(-13)?.loadChildren).toBeTypeOf("function");
        expect(children.at(-12)?.path).toBe("deudas");
        expect(children.at(-12)?.loadChildren).toBeTypeOf("function");
        expect(children.at(-11)?.path).toBe("notificaciones");
        expect(children.at(-11)?.loadChildren).toBeTypeOf("function");
        expect(children.at(-10)?.path).toBe("actividad");
        expect(children.at(-10)?.loadChildren).toBeTypeOf("function");
        expect(children.at(-9)?.path).toBe("personas");
        expect(children.at(-9)?.loadChildren).toBeTypeOf("function");
        expect(children.at(-8)?.path).toBe("prestamos");
        expect(children.at(-8)?.loadChildren).toBeTypeOf("function");
        expect(children.at(-7)?.path).toBe("inversiones");
        expect(children.at(-7)?.loadChildren).toBeTypeOf("function");
        for (const [offset, path] of [
            [-6, "presupuestos"],
            [-5, "reportes"],
            [-4, "categorias"],
            [-3, "listas"],
            [-2, "administracion"],
        ] as const) {
            expect(children.at(offset)?.path).toBe(path);
            expect(children.at(offset)?.loadChildren).toBeTypeOf("function");
        }
        expect(children.at(-1)?.title).toBe("No encontrada · Zephyrus");
        expect(routes.some((route) => route.path === "**")).toBe(false);
    });

    it("sin sesión / redirige a /acceso y carga la pantalla de acceso", async () => {
        const router = setup("anonymous");
        const harness = await RouterTestingHarness.create();
        const component = await harness.navigateByUrl("/", AccessPageComponent);
        expect(component).toBeInstanceOf(AccessPageComponent);
        expect(router.url).toBe("/acceso");
        expect(document.title).toBe("Acceso · Zephyrus");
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
        expect(document.title).toBe("Inicio · Zephyrus");
        await harness.navigateByUrl("/acceso");
        expect(router.url).toBe("/");
    });

    it("con sesión /perfil carga el perfil dentro del shell con su título", async () => {
        setup("authenticated");
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/perfil", ShellComponent);
        expect(dom(harness).querySelector("zx-shell main#contenido zx-profile-page")).not.toBeNull();
        expect(document.title).toBe("Perfil · Zephyrus");
    });

    it("con sesión, una URL desconocida muestra la 404 dentro del shell sin redirigir", async () => {
        const router = setup("authenticated");
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/no-existe", ShellComponent);
        expect(router.url).toBe("/no-existe");
        expect(dom(harness).querySelector("zx-shell main#contenido zx-not-found-page")).not.toBeNull();
        expect(document.title).toBe("No encontrada · Zephyrus");
    });

    describe("cuentas", () => {
        it("con sesión /cuentas carga la lista dentro del shell con su título y «Cuentas» activo en la cabecera", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cuentas", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-accounts-page")).not.toBeNull();
            expect(document.title).toBe("Cuentas · Zephyrus");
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
            expect(document.title).toBe("Cuentas · Zephyrus");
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
            expect(document.title).toBe("Detalle de cuenta · Zephyrus");
            await harness.navigateByUrl("/cuentas/abc/editar", ShellComponent);
            expect(router.url).toBe("/cuentas/abc(modal:cuenta/abc/editar)");
            expect(dom(harness).querySelector("zx-account-detail-page")).not.toBeNull();
            expect(document.title).toBe("Detalle de cuenta · Zephyrus");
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
            expect(aux[0]?.data?.["modal"]).toMatchObject({ size: "xl", tall: true });
            expect(aux[1]?.data?.["modal"]).toMatchObject({ size: "xl" });
            expect((aux[1]?.data?.["modal"] as { tall?: boolean }).tall).toBeUndefined();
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

    describe("movimientos", () => {
        it("movimientos/nuevo existe antes de ** con título, writeAccessGuard y la guarda de salida", async () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((route) => route.path === "movimientos");
            expect(index).toBeGreaterThan(-1);
            expect(index).toBeLessThan(children.findIndex((route) => route.path === "**"));
            const module = (await (children[index]?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            const create = module.find((route) => route.path === "nuevo");
            expect(create?.title).toBe("Nuevo movimiento · Zephyrus");
            expect(create?.canActivate).toEqual([writeAccessGuard]);
            expect(create?.canDeactivate).toEqual([unsavedMovementChangesGuard]);
            expect(create?.component).toBe(MovementFormPageComponent);
        });

        it("con sesión /movimientos/nuevo carga el formulario dentro del shell con su título", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/movimientos/nuevo?cuenta=zz&tipo=XX", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-movement-form-page")).not.toBeNull();
            expect(document.title).toBe("Nuevo movimiento · Zephyrus");
        });

        it("un lector que abre /movimientos/nuevo vuelve a /cuentas", async () => {
            const router = setup("authenticated", "READER");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/movimientos/nuevo", ShellComponent);
            expect(router.url).toBe("/cuentas");
            expect(dom(harness).querySelector("zx-movement-form-page")).toBeNull();
        });

        it("el catálogo de navegación incluye «Movimientos» y /movimientos/nuevo no lo marca activo", async () => {
            const item = NAV_ITEMS.find((entry) => entry.path === "movimientos");
            expect(item?.label).toBe("Movimientos");
            expect(NAV_ITEMS.some((entry) => entry.path.startsWith("movimientos/"))).toBe(false);
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/movimientos/nuevo", ShellComponent);
            expect(navEntry(harness, "/movimientos/nuevo")).toBeNull();
            const link = navEntry(harness, "/movimientos");
            expect(link).not.toBeNull();
            expect(link?.getAttribute("aria-current")).toBeNull();
        });

        it("/movimientos existe como hoja sin writeAccessGuard, con título y la página global", async () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const entry = children.find((route) => route.path === "movimientos");
            const module = (await (entry?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            const list = module.find((route) => route.path === "");
            expect(list?.title).toBe("Movimientos · Zephyrus");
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
                expect(document.title).toBe("Movimientos · Zephyrus");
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
            expect(aux.map((route) => route.path)).toEqual(["tarjeta/:id/nueva-compra", "compras/nueva"]);
            for (const route of aux) {
                expect(route.canActivate).toEqual([writeAccessGuard]);
                expect(route.canDeactivate).toEqual([modalLeaveGuard]);
                expect(await (route.loadComponent as () => Promise<unknown>)()).toBe(ModalRouteHostComponent);
                expect(route.data?.["modal"]).toMatchObject({ size: "2xl", tall: true });
            }
        });

        it("el catálogo no cambia y «Tarjetas y plazos» aparece con la ruta, activo también en /tarjetas/abc", async () => {
            expect(NAV_ITEMS.filter((item) => item.path === "tarjetas")).toHaveLength(1);
            expect(NAV_ITEMS).toHaveLength(21);
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            const link = navEntry(harness, "/tarjetas");
            expect(link?.textContent).toContain("Tarjetas y plazos");
            await harness.navigateByUrl("/tarjetas/abc", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-installment-detail-page")).not.toBeNull();
            expect(document.title).toBe("Compra a plazos · Zephyrus");
            expect(navEntry(harness, "/tarjetas")?.getAttribute("aria-current")).toBe("page");
        });

        it.each([["/tarjetas", "zx-installments-page", "Tarjetas y compras a plazos · Zephyrus"]])(
            "con sesión %s carga su pantalla dentro del shell con su título",
            async (url, selector, title) => {
                setup("authenticated");
                const harness = await RouterTestingHarness.create();
                await harness.navigateByUrl(url, ShellComponent);
                expect(dom(harness).querySelector(`zx-shell main#contenido ${selector}`)).not.toBeNull();
                expect(document.title).toBe(title);
                expect(navEntry(harness, "/tarjetas")?.getAttribute("aria-current")).toBe("page");
            },
        );

        it("el enlace anterior /tarjetas/nueva?cuenta=abc abre el modal de esa tarjeta sobre /tarjetas y conserva la consulta", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/tarjetas/nueva?cuenta=abc", ShellComponent);
            expect(router.url).toBe("/tarjetas(modal:tarjeta/abc/nueva-compra)?cuenta=abc");
            expect(dom(harness).querySelector("zx-installments-page")).not.toBeNull();
            expect(dom(harness).querySelector("zx-modal-route-host")).not.toBeNull();
            expect(document.title).toBe("Tarjetas y compras a plazos · Zephyrus");
        });

        it("sin cuenta, /tarjetas/nueva abre el modal con la lista de tarjetas", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/tarjetas/nueva", ShellComponent);
            expect(router.url).toBe("/tarjetas(modal:compras/nueva)");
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
            expect(module[0]?.title).toBe("Cortes y pagos de tarjeta · Zephyrus");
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
                const data = route.data?.["modal"] as { size: string; tall?: boolean };
                expect(data.size).toBe("2xl");
                expect(data.tall).toBeUndefined();
                expect(route.data?.["modal"]).toMatchObject({
                    discard: { discardTitle: "¿Descartar el pago?", discardCancel: "Seguir editando" },
                });
            }
        });

        it("el catálogo tiene 21, «Cortes y pagos» aparece con la ruta y «Cuentas» queda activa en /cortes/abc/pagar", async () => {
            expect(NAV_ITEMS.filter((item) => item.path === "cortes")).toHaveLength(1);
            expect(NAV_ITEMS).toHaveLength(21);
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(navEntry(harness, "/cortes")?.textContent).toContain("Cortes y pagos");
            await harness.navigateByUrl("/cortes/abc/pagar", ShellComponent);
            const current = dom(harness).querySelector("zx-top-nav a[aria-current='page']");
            expect(current?.textContent).toContain("Cuentas");
        });

        it("con sesión /cortes carga su pantalla dentro del shell con su título", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cortes", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-cutoffs-page")).not.toBeNull();
            expect(document.title).toBe("Cortes y pagos de tarjeta · Zephyrus");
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
        it("existe antes de ** con carga diferida y trae las cinco rutas en orden con sus títulos y guardas", async () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((route) => route.path === "grupo");
            expect(index).toBeGreaterThan(-1);
            expect(index).toBeLessThan(children.findIndex((route) => route.path === "**"));
            expect(children[index]?.loadChildren).toBeTypeOf("function");
            const module = (await (children[index]?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(module.map((route) => route.path)).toEqual(["", "nuevo", ":id", ":id/editar", ":id/miembros/nuevo"]);
            expect(module.map((route) => route.title)).toEqual([
                "Grupo familiar · Zephyrus",
                "Nuevo grupo · Zephyrus",
                "Detalle del grupo · Zephyrus",
                "Editar grupo · Zephyrus",
                "Agregar miembro · Zephyrus",
            ]);
            expect(module.filter((route) => route.canActivate !== undefined).map((route) => route.path)).toEqual([
                "nuevo",
            ]);
        });

        it("«Grupo familiar» aparece en el menú y queda activo en /grupo/abc/miembros/nuevo", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(navEntry(harness, "/grupo")?.textContent).toContain("Grupo familiar");
            await harness.navigateByUrl("/grupo/abc/miembros/nuevo", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-member-form-page")).not.toBeNull();
            expect(document.title).toBe("Agregar miembro · Zephyrus");
            expect(navEntry(harness, "/grupo")?.getAttribute("aria-current")).toBe("page");
        });

        it("un lector global que abre /grupo/nuevo vuelve a /grupo", async () => {
            const router = setup("authenticated", "READER");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/grupo/nuevo", ShellComponent);
            expect(router.url).toBe("/grupo");
            expect(dom(harness).querySelector("zx-group-form-page")).toBeNull();
        });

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
                "Gastos del grupo · Zephyrus",
                "Registrar gasto del grupo · Zephyrus",
                "Editar gasto del grupo · Zephyrus",
                "Detalle del gasto · Zephyrus",
            ]);
            expect(module.filter((route) => route.canActivate !== undefined).map((route) => route.path)).toEqual([
                "nuevo",
                ":id/editar",
            ]);
        });

        it("«Gastos del grupo» aparece en el menú y queda activo en /gastos-grupo/abc", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(navEntry(harness, "/gastos-grupo")?.textContent).toContain("Gastos del grupo");
            await harness.navigateByUrl("/gastos-grupo/abc", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-expense-detail-page")).not.toBeNull();
            expect(document.title).toBe("Detalle del gasto · Zephyrus");
            expect(navEntry(harness, "/gastos-grupo")?.getAttribute("aria-current")).toBe("page");
        });

        it("un lector global que abre /gastos-grupo/nuevo vuelve a /gastos-grupo", async () => {
            const router = setup("authenticated", "READER");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/gastos-grupo/nuevo", ShellComponent);
            expect(router.url).toBe("/gastos-grupo");
            expect(dom(harness).querySelector("zx-expense-form-page")).toBeNull();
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

        it("«Balances» aparece en el menú sin editar nav-items.ts y queda activo en /balances/mi-parte", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(navEntry(harness, "/balances")?.textContent).toContain("Balances");
            await harness.navigateByUrl("/balances/mi-parte", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-balances-layout")).not.toBeNull();
            expect(document.title).toBe("Mi parte · Zephyrus");
            expect(navEntry(harness, "/balances")?.getAttribute("aria-current")).toBe("page");
            await harness.navigateByUrl("/balances", ShellComponent);
            expect(document.title).toBe("Balances y plan · Zephyrus");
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
                "Pagos recurrentes · Zephyrus",
                "Nuevo pago recurrente · Zephyrus",
                "Pago recurrente · Zephyrus",
                "Editar pago recurrente · Zephyrus",
                "Confirmar pago · Zephyrus",
            ]);
            expect(module.filter((route) => route.canActivate !== undefined).map((route) => route.path)).toEqual([
                "nuevo",
                ":id/editar",
                ":id/confirmar",
            ]);
        });

        it("«Pagos recurrentes» aparece con la ruta y activo en /pagos-recurrentes/abc/confirmar", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(navEntry(harness, "/pagos-recurrentes")?.textContent).toContain("Pagos recurrentes");
            await harness.navigateByUrl("/pagos-recurrentes/abc/confirmar", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-confirm-form-page")).not.toBeNull();
            expect(document.title).toBe("Confirmar pago · Zephyrus");
            expect(navEntry(harness, "/pagos-recurrentes")?.getAttribute("aria-current")).toBe("page");
        });

        it("un lector que abre /pagos-recurrentes/nuevo vuelve a /pagos-recurrentes", async () => {
            const router = setup("authenticated", "READER");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/pagos-recurrentes/nuevo", ShellComponent);
            expect(router.url).toBe("/pagos-recurrentes");
            expect(dom(harness).querySelector("zx-recurring-form-page")).toBeNull();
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
            const index = children.findIndex((route) => route.path === path);
            expect(index).toBeGreaterThan(-1);
            expect(index).toBeLessThan(children.findIndex((route) => route.path === "**"));
            expect(children[index]?.loadChildren).toBeTypeOf("function");
            const module = (await (children[index]?.loadChildren as () => Promise<{ default: Routes }>)()).default;
            expect(module.map((route) => route.path)).toEqual(expected);
        });

        it("los títulos de las dos pantallas son «Notificaciones · Zephyrus» y «Actividad · Zephyrus»", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/notificaciones", ShellComponent);
            expect(document.title).toBe("Notificaciones · Zephyrus");
            expect(dom(harness).querySelector("zx-shell main#contenido zx-notifications-page")).not.toBeNull();
            await harness.navigateByUrl("/actividad", ShellComponent);
            expect(document.title).toBe("Actividad · Zephyrus");
            expect(dom(harness).querySelector("zx-shell main#contenido zx-activity-page")).not.toBeNull();
        });

        it("«Notificaciones» y «Actividad» aparecen en el menú sin editar nav-items.ts y quedan activos en su ruta", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/notificaciones", ShellComponent);
            const sheetEntries = NAV_ITEMS.filter((item) => item.sheet !== undefined).map((item) => item.path);
            expect(sheetEntries).toEqual(expect.arrayContaining(["notificaciones", "actividad"]));
            expect(dom(harness).querySelector("[data-testid='header-title']")?.textContent.trim()).toBe(
                "Notificaciones",
            );
            expect(navEntry(harness, "/actividad")?.textContent).toContain("Actividad");
            await harness.navigateByUrl("/actividad", ShellComponent);
            expect(navEntry(harness, "/actividad")?.getAttribute("aria-current")).toBe("page");
        });

        it("una ruta desconocida bajo cada pantalla vuelve a su raíz", async () => {
            const router = setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/notificaciones/zzz", ShellComponent);
            expect(router.url).toBe("/notificaciones");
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
    describe("personas", () => {
        it("el hijo personas existe antes de ** y carga diferido", () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const index = children.findIndex((child) => child.path === "personas");
            expect(index).toBeGreaterThan(-1);
            expect(children[index]?.loadChildren).toBeTypeOf("function");
            expect(children[index + 1]?.path).toBe("prestamos");
        });

        it("con el hijo el menú ofrece «Contactos» (ruta /personas) sin cambiar el catálogo y sin él no", () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const withChild = availableNavItems(
                NAV_ITEMS,
                children.map((child) => child.path),
            ).map((item) => item.label);
            expect(withChild).toContain("Contactos");
            expect(availableNavItems(NAV_ITEMS, ["", "perfil"]).map((item) => item.label)).not.toContain("Contactos");
            expect(NAV_ITEMS).toHaveLength(21);
        });
    });

    describe("prestamos e inversiones", () => {
        it("ambos hijos existen antes de ** y cargan diferido", () => {
            const children = routes.find((route) => route.path === "")?.children ?? [];
            const loans = children.findIndex((child) => child.path === "prestamos");
            expect(children[loans]?.loadChildren).toBeTypeOf("function");
            expect(children[loans + 1]?.path).toBe("inversiones");
            expect(children[loans + 1]?.loadChildren).toBeTypeOf("function");
            expect(children.slice(loans + 2, loans + 6).map((child) => child.path)).toEqual([
                "presupuestos",
                "reportes",
                "categorias",
                "listas",
            ]);
            expect(children[loans + 6]?.path).toBe("administracion");
            expect(children[loans + 7]?.path).toBe("**");
        });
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
