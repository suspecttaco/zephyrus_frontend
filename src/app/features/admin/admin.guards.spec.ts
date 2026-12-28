import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, type UrlTree } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { adminGuard } from "./admin.guards";

function run(role: GlobalRole | null) {
    TestBed.configureTestingModule({
        providers: [{ provide: AuthService, useValue: { role: signal(role) } }],
    });
    const result = TestBed.runInInjectionContext(() => adminGuard({} as never, {} as never));
    const toasts = TestBed.inject(ToastService)
        .toasts()
        .map((toast) => ({ variant: toast.variant, message: toast.message }));
    return { result, toasts, router: TestBed.inject(Router) };
}

describe("adminGuard", () => {
    it("el administrador entra sin aviso", () => {
        const { result, toasts } = run("SYSTEM_ADMIN");
        expect(result).toBe(true);
        expect(toasts).toEqual([]);
    });

    it.each<GlobalRole | null>(["MEMBER", "READER", null])("el rol %s sale a «/» con el aviso", (role) => {
        const { result, toasts, router } = run(role);
        expect(router.serializeUrl(result as UrlTree)).toBe("/");
        expect(toasts).toEqual([
            { variant: "warning", message: "Esta sección es solo para el administrador del sistema." },
        ]);
    });
});
