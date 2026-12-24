import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, UrlTree, type ActivatedRouteSnapshot, type RouterStateSnapshot } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { routes } from "@app/app.routes";
import { anonymousGuard, authGuard } from "./auth.guards";
import { AuthService, type AuthStatus } from "./auth.service";

function setup(status: AuthStatus) {
    const state = signal<AuthStatus>(status);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: AuthService, useValue: { status: state.asReadonly(), restorePhase: () => "done" } },
        ],
    });
    return { router: TestBed.inject(Router), state };
}

function run(guard: typeof authGuard, url: string) {
    return TestBed.runInInjectionContext(() =>
        guard({} as unknown as ActivatedRouteSnapshot, { url } as unknown as RouterStateSnapshot),
    );
}

describe("authGuard", () => {
    it("deja pasar a un usuario autenticado", () => {
        setup("authenticated");
        expect(run(authGuard, "/cuentas")).toBe(true);
    });

    it("redirige al anónimo a /acceso con retorno", () => {
        const { router } = setup("anonymous");
        const result = run(authGuard, "/cuentas?x=1");
        expect(result).toBeInstanceOf(UrlTree);
        expect(router.serializeUrl(result as UrlTree)).toBe("/acceso?retorno=%2Fcuentas%3Fx%3D1");
    });

    it("omite retorno para /", () => {
        const { router } = setup("anonymous");
        expect(router.serializeUrl(run(authGuard, "/") as UrlTree)).toBe("/acceso");
    });

    it("no deja pasar mientras se verifica la sesión", () => {
        setup("checking");
        expect(run(authGuard, "/cuentas")).toBeInstanceOf(UrlTree);
    });
});

describe("anonymousGuard", () => {
    it("redirige a / a un usuario autenticado", () => {
        const { router } = setup("authenticated");
        const result = run(anonymousGuard, "/acceso");
        expect(router.serializeUrl(result as UrlTree)).toBe("/");
    });

    it("deja pasar al anónimo", () => {
        setup("anonymous");
        expect(run(anonymousGuard, "/acceso")).toBe(true);
    });
});

describe("guardas durante la restauración", () => {
    it.each([
        ["authGuard", authGuard, "authenticated", true],
        ["anonymousGuard", anonymousGuard, "anonymous", true],
    ] as const)("%s decide solo cuando la restauración termina", async (_name, guard, final, expected) => {
        const state = signal<AuthStatus>("checking");
        let settle: () => void = () => undefined;
        const ready = new Promise<void>((resolve) => (settle = resolve));
        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                { provide: AuthService, useValue: { status: state, restorePhase: () => "restoring", ready } },
            ],
        });
        let result: unknown;
        const pending = Promise.resolve(run(guard, "/cuentas")).then((value) => (result = value));
        await Promise.resolve();
        expect(result).toBeUndefined();
        state.set(final);
        settle();
        await pending;
        expect(result).toBe(expected);
    });
});

describe("rutas protegidas", () => {
    it("sin sesión, una ruta desconocida termina en /acceso con retorno de la URL pedida", async () => {
        TestBed.configureTestingModule({
            providers: [
                provideRouter(routes),
                {
                    provide: AuthService,
                    useValue: { status: signal<AuthStatus>("anonymous").asReadonly(), restorePhase: () => "done" },
                },
            ],
        });
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/no-existe");
        expect(TestBed.inject(Router).url).toBe("/acceso?retorno=%2Fno-existe");
    });
});
