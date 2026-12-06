import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { routes } from "@app/app.routes";
import { anonymousGuard, authGuard, AuthService, type AuthStatus } from "@app/core/auth";
import { AccessPageComponent } from "@app/features/auth/access-page.component";
import { ShellComponent } from "@app/features/shell/shell.component";

const dom = (harness: RouterTestingHarness) => harness.fixture.nativeElement as HTMLElement;

function setup(status: AuthStatus) {
    const auth = {
        status: signal<AuthStatus>(status).asReadonly(),
        user: signal({
            id: "1",
            email: "a@b.c",
            name: "Ana",
            role: "MEMBER",
            createdAt: "2026-12-01T00:00:00.000Z",
        }).asReadonly(),
        role: signal("MEMBER").asReadonly(),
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

    it("el padre autenticado lleva authGuard y el shell diferido; sus hijos son inicio, perfil y ** al final", () => {
        const shell = routes.find((route) => route.path === "");
        expect(shell?.canActivate).toEqual([authGuard]);
        expect(shell?.loadComponent).toBeTypeOf("function");
        const children = shell?.children ?? [];
        expect(children.map((child) => child.path)).toEqual(["", "perfil", "**"]);
        expect(children[0]?.title).toBe("Inicio · Zephyrus");
        expect(children[0]?.pathMatch).toBe("full");
        expect(children[1]?.title).toBe("Perfil · Zephyrus");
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
});
