import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, UrlTree, type ActivatedRouteSnapshot, type RouterStateSnapshot } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { expenseCreateGuard, expenseEditGuard } from "./expenses.guards";

function run(role: GlobalRole) {
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { role: signal(role) } }] });
    const result = TestBed.runInInjectionContext(() =>
        expenseCreateGuard({} as unknown as ActivatedRouteSnapshot, {} as unknown as RouterStateSnapshot),
    );
    return { result, router: TestBed.inject(Router), toasts: TestBed.inject(ToastService) };
}

afterEach(() => {
    TestBed.resetTestingModule();
});

describe("expenseCreateGuard", () => {
    it("un lector global vuelve a /gastos-grupo con el aviso de solo lectura, una sola vez", () => {
        const { result, router, toasts } = run("READER");
        expect(result).toBeInstanceOf(UrlTree);
        expect(router.serializeUrl(result as UrlTree)).toBe("/gastos-grupo");
        expect(toasts.toasts().map((toast) => toast.message)).toEqual([
            "Tu rol en este hogar es de solo lectura: no puedes registrar gastos.",
        ]);
    });

    it.each<GlobalRole>(["MEMBER", "HOUSEHOLD_ADMIN"])("%s pasa sin aviso", (role) => {
        const { result, toasts } = run(role);
        expect(result).toBe(true);
        expect(toasts.toasts()).toHaveLength(0);
    });
});

describe("expenseEditGuard", () => {
    function runEdit(role: GlobalRole) {
        TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { role: signal(role) } }] });
        const route = { paramMap: new Map([["id", "abc"]]) } as unknown as ActivatedRouteSnapshot;
        const result = TestBed.runInInjectionContext(() =>
            expenseEditGuard(route, {} as unknown as RouterStateSnapshot),
        );
        return { result, router: TestBed.inject(Router), toasts: TestBed.inject(ToastService) };
    }

    it("un lector vuelve al detalle del gasto con un aviso que habla de editar", () => {
        const { result, router, toasts } = runEdit("READER");
        expect(result).toBeInstanceOf(UrlTree);
        expect(router.serializeUrl(result as UrlTree)).toBe("/gastos-grupo/abc");
        expect(toasts.toasts().map((toast) => toast.message)).toEqual([
            "No puedes editar este gasto con tu rol en el hogar.",
        ]);
    });

    it.each<GlobalRole>(["MEMBER", "HOUSEHOLD_ADMIN"])("%s pasa sin aviso", (role) => {
        const { result, toasts } = runEdit(role);
        expect(result).toBe(true);
        expect(toasts.toasts()).toHaveLength(0);
    });
});
