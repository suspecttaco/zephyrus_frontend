import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
    convertToParamMap,
    Router,
    UrlTree,
    type ActivatedRouteSnapshot,
    type RouterStateSnapshot,
} from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { peopleWriteGuard } from "./people.guards";

function run(role: GlobalRole, readOnly: "person" | "debt") {
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { role: signal(role) } }] });
    const route = { data: { readOnly } } as unknown as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() => peopleWriteGuard(route, {} as unknown as RouterStateSnapshot));
    return { result, router: TestBed.inject(Router), toasts: TestBed.inject(ToastService) };
}

describe("peopleWriteGuard", () => {
    afterEach(() => {
        TestBed.resetTestingModule();
    });

    it("un lector global vuelve a /contactos desde el alta de contacto con su aviso", () => {
        const { result, router, toasts } = run("READER", "person");
        expect(result).toBeInstanceOf(UrlTree);
        expect(router.serializeUrl(result as UrlTree)).toBe("/contactos");
        expect(toasts.toasts().map((toast) => toast.message)).toEqual([
            "Tu rol es de solo lectura: no puedes registrar ni cambiar contactos.",
        ]);
    });

    it("un lector global vuelve a /contactos/deudas desde el alta de deuda con su aviso", () => {
        const { result, router, toasts } = run("READER", "debt");
        expect(router.serializeUrl(result as UrlTree)).toBe("/contactos/deudas");
        expect(toasts.toasts().map((toast) => toast.message)).toEqual([
            "Tu rol es de solo lectura: no puedes registrar deudas.",
        ]);
    });

    it("un lector global vuelve al contacto desde el cobro agrupado con su aviso", () => {
        TestBed.configureTestingModule({
            providers: [{ provide: AuthService, useValue: { role: signal<GlobalRole>("READER") } }],
        });
        const route = {
            data: { readOnly: "collect" },
            paramMap: convertToParamMap({ id: "a1000000-0000-4000-8000-000000000001" }),
        } as unknown as ActivatedRouteSnapshot;
        const result = TestBed.runInInjectionContext(() =>
            peopleWriteGuard(route, {} as unknown as RouterStateSnapshot),
        );
        expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe(
            "/contactos/a1000000-0000-4000-8000-000000000001",
        );
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        ).toEqual(["Tu rol es de solo lectura: no puedes registrar cobros."]);
    });

    it.each<GlobalRole>(["MEMBER", "SYSTEM_ADMIN"])("%s pasa sin aviso", (role) => {
        const { result, toasts } = run(role, "debt");
        expect(result).toBe(true);
        expect(toasts.toasts()).toHaveLength(0);
    });
});
