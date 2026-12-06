import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { routes } from "@app/app.routes";
import { anonymousGuard, authGuard, AuthService, type AuthStatus } from "@app/core/auth";
import { AccessPageComponent } from "@app/features/auth/access-page.component";
import { HomePlaceholderComponent } from "@app/features/home/home-placeholder.component";

function setup(status: AuthStatus) {
    const auth = {
        status: signal<AuthStatus>(status).asReadonly(),
        user: signal({ id: "1", email: "a@b.c", name: "Ana", role: "MEMBER", createdAt: "x" }).asReadonly(),
        role: signal("MEMBER").asReadonly(),
        logout: vi.fn(),
    };
    TestBed.configureTestingModule({ providers: [provideRouter(routes), { provide: AuthService, useValue: auth }] });
    return TestBed.inject(Router);
}

describe("app.routes", () => {
    it("declara /acceso y / con carga diferida, guardas y títulos", () => {
        const access = routes.find((route) => route.path === "acceso");
        const home = routes.find((route) => route.path === "");
        expect(access?.loadChildren).toBeTypeOf("function");
        expect(access?.canActivate).toEqual([anonymousGuard]);
        expect(access?.title).toBe("Acceso · Zephyrus");
        expect(home?.loadChildren).toBeTypeOf("function");
        expect(home?.canActivate).toEqual([authGuard]);
        expect(home?.title).toBe("Inicio · Zephyrus");
        expect(routes.find((route) => route.path === "**")?.redirectTo).toBe("");
    });

    it("sin sesión / redirige a /acceso y carga la pantalla de acceso", async () => {
        const router = setup("anonymous");
        const harness = await RouterTestingHarness.create();
        const component = await harness.navigateByUrl("/", AccessPageComponent);
        expect(component).toBeInstanceOf(AccessPageComponent);
        expect(router.url).toBe("/acceso");
        expect(document.title).toBe("Acceso · Zephyrus");
    });

    it("con sesión / carga el inicio y /acceso redirige a /", async () => {
        const router = setup("authenticated");
        const harness = await RouterTestingHarness.create();
        const home = await harness.navigateByUrl("/", HomePlaceholderComponent);
        expect(home).toBeInstanceOf(HomePlaceholderComponent);
        expect(document.title).toBe("Inicio · Zephyrus");
        await harness.navigateByUrl("/acceso");
        expect(router.url).toBe("/");
        await harness.navigateByUrl("/no-existe");
        expect(router.url).toBe("/");
    });
});
