import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { routes } from "@app/app.routes";
import { anonymousGuard, authGuard, AuthService, type AuthStatus, type GlobalRole } from "@app/core/auth";
import { AccessPageComponent } from "@app/features/auth/access-page.component";
import { ShellComponent } from "@app/features/shell/shell.component";

const dom = (harness: RouterTestingHarness) => harness.fixture.nativeElement as HTMLElement;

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
    it("declara /acceso con carga diferida, guarda y título", () => {
        const access = routes.find((route) => route.path === "acceso");
        expect(access?.loadChildren).toBeTypeOf("function");
        expect(access?.canActivate).toEqual([anonymousGuard]);
        expect(access?.title).toBe("Acceso · Zephyrus");
    });

    it("el padre autenticado lleva authGuard y el shell diferido; sus hijos son inicio, perfil, cuentas y ** al final", () => {
        const shell = routes.find((route) => route.path === "");
        expect(shell?.canActivate).toEqual([authGuard]);
        expect(shell?.loadComponent).toBeTypeOf("function");
        const children = shell?.children ?? [];
        expect(children.map((child) => child.path)).toEqual(["", "perfil", "cuentas", "**"]);
        expect(children[0]?.title).toBe("Inicio · Zephyrus");
        expect(children[0]?.pathMatch).toBe("full");
        expect(children[1]?.title).toBe("Perfil · Zephyrus");
        expect(children[2]?.title).toBe("Cuentas · Zephyrus");
        expect(children[2]?.loadChildren).toBeTypeOf("function");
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
        expect(dom(harness).querySelector("zx-shell main#contenido zx-home-page")).not.toBeNull();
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
        it("con sesión /cuentas carga la lista dentro del shell con su título y «Cuentas» activo en la barra lateral", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cuentas", ShellComponent);
            expect(dom(harness).querySelector("zx-shell main#contenido zx-accounts-page")).not.toBeNull();
            expect(document.title).toBe("Cuentas · Zephyrus");
            const link = dom(harness).querySelector("zx-sidebar a[href='/cuentas']");
            expect(link?.textContent).toContain("Cuentas");
            expect(link?.getAttribute("aria-current")).toBe("page");
        });

        it("el catálogo muestra «Cuentas» sin editar nav-items.ts", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/perfil", ShellComponent);
            expect(dom(harness).querySelector("zx-sidebar a[href='/cuentas']")).not.toBeNull();
        });

        it("/cuentas/nueva carga el formulario de alta, no el detalle de una cuenta «nueva»", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cuentas/nueva", ShellComponent);
            expect(dom(harness).querySelector("zx-account-form-page")).not.toBeNull();
            expect(dom(harness).querySelector("zx-account-detail-page")).toBeNull();
            expect(document.title).toBe("Nueva cuenta · Zephyrus");
        });

        it("/cuentas/:id carga el detalle y /cuentas/:id/editar el formulario, cada uno con su título", async () => {
            setup("authenticated");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cuentas/abc", ShellComponent);
            expect(dom(harness).querySelector("zx-account-detail-page")).not.toBeNull();
            expect(document.title).toBe("Detalle de cuenta · Zephyrus");
            await harness.navigateByUrl("/cuentas/abc/editar", ShellComponent);
            expect(dom(harness).querySelector("zx-account-form-page")).not.toBeNull();
            expect(document.title).toBe("Editar cuenta · Zephyrus");
        });

        it.each(["/cuentas/nueva", "/cuentas/abc/editar"])("un lector que abre %s vuelve a /cuentas", async (url) => {
            const router = setup("authenticated", "READER");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl(url, ShellComponent);
            expect(router.url).toBe("/cuentas");
            expect(dom(harness).querySelector("zx-accounts-page")).not.toBeNull();
        });

        it("sin sesión, /cuentas lleva a /acceso conservando el retorno", async () => {
            const router = setup("anonymous");
            const harness = await RouterTestingHarness.create();
            await harness.navigateByUrl("/cuentas/nueva");
            expect(router.url).toBe("/acceso?retorno=%2Fcuentas%2Fnueva");
        });
    });
});
