import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ConfirmDialogService, ToastService } from "@app/shared";
import { BUDGETS_ROUTES } from "./budgets.routes";
import { budgetWriteGuard, unsavedBudgetGuard } from "./budgets.guards";
import { CATEGORIES_ROUTES } from "./categories.routes";
import { REPORTS_ROUTES } from "./reports.routes";
import { REPORTS_TEXTS } from "./reports-texts";
import { contextFor, roleStateOf } from "./reports-context";
import type { MemberDirectory } from "@app/core/groups";
import { ANA_ID, GROUP_ID } from "@app/core/groups/group-fixtures";

describe("rutas de F22", () => {
    it("presupuestos: lista y alta (nuevo antes del comodín) con títulos y guardas", () => {
        expect(BUDGETS_ROUTES.map((route) => route.path)).toEqual(["", "nuevo", "**"]);
        expect(BUDGETS_ROUTES[0]?.title).toBe("Presupuestos · Zephyrus");
        expect(BUDGETS_ROUTES[0]?.providers).toHaveLength(1);
        expect(BUDGETS_ROUTES[1]?.title).toBe("Registrar presupuesto · Zephyrus");
        expect(BUDGETS_ROUTES[1]?.canActivate).toEqual([budgetWriteGuard]);
        expect(BUDGETS_ROUTES[1]?.canDeactivate).toEqual([unsavedBudgetGuard]);
        expect(BUDGETS_ROUTES[2]?.redirectTo).toBe("");
    });

    it("reportes y categorías: una sola ruta con título y estado de alcance de ruta", () => {
        expect(REPORTS_ROUTES.map((route) => route.path)).toEqual(["", "**"]);
        expect(REPORTS_ROUTES[0]?.title).toBe("Reportes · Zephyrus");
        expect(REPORTS_ROUTES[0]?.providers).toHaveLength(1);
        expect(CATEGORIES_ROUTES.map((route) => route.path)).toEqual(["", "**"]);
        expect(CATEGORIES_ROUTES[0]?.title).toBe("Categorías · Zephyrus");
        expect(CATEGORIES_ROUTES[0]?.providers).toHaveLength(1);
    });
});

describe("budgetWriteGuard", () => {
    function run(role: GlobalRole) {
        const toasts: string[] = [];
        TestBed.configureTestingModule({
            providers: [
                { provide: AuthService, useValue: { role: signal(role) } },
                { provide: ToastService, useValue: { show: (t: { message: string }) => toasts.push(t.message) } },
            ],
        });
        const result = TestBed.runInInjectionContext(() => budgetWriteGuard({} as never, {} as never));
        return { result, toasts, router: TestBed.inject(Router) };
    }

    it.each(["MEMBER", "HOUSEHOLD_ADMIN"] as const)("deja pasar al rol global %s", (role) => {
        expect(run(role).result).toBe(true);
    });

    it("el lector global vuelve a /presupuestos con un aviso", () => {
        const { result, toasts, router } = run("READER");
        expect(router.serializeUrl(result as never)).toBe("/presupuestos");
        expect(toasts).toEqual([REPORTS_TEXTS.form.readOnly]);
    });

    it("la guarda de salida confirma solo con cambios sin guardar", async () => {
        const confirm = vi.fn().mockResolvedValue(false);
        TestBed.configureTestingModule({
            providers: [
                { provide: AuthService, useValue: { status: signal("authenticated") } },
                { provide: ConfirmDialogService, useValue: { confirm } },
            ],
        });
        const dirty = { hasUnsavedChanges: () => true };
        const clean = { hasUnsavedChanges: () => false };
        expect(
            TestBed.runInInjectionContext(() => unsavedBudgetGuard(clean, {} as never, {} as never, {} as never)),
        ).toBe(true);
        expect(
            await TestBed.runInInjectionContext(() => unsavedBudgetGuard(dirty, {} as never, {} as never, {} as never)),
        ).toBe(false);
        expect(confirm).toHaveBeenCalledTimes(1);
    });
});

describe("contextFor", () => {
    function ctx(role: GlobalRole, groupRole: string | null) {
        const directory = { rosterOf: () => (groupRole === null ? undefined : { status: "ready", role: groupRole }) };
        const auth = { role: signal(role), user: signal({ id: ANA_ID }) };
        return {
            context: contextFor(auth as never, directory as never, GROUP_ID),
            state: roleStateOf(directory as unknown as MemberDirectory, GROUP_ID),
        };
    }

    it.each([
        ["MEMBER", "GROUP_ADMIN", true],
        ["MEMBER", "MEMBER", false],
        ["MEMBER", "READER", false],
        ["READER", "GROUP_ADMIN", false],
        ["HOUSEHOLD_ADMIN", null, true],
        ["MEMBER", null, false],
    ] as const)("rol global %s y de grupo %s → canWrite %s", (role, groupRole, expected) => {
        expect(ctx(role, groupRole).context.canWrite).toBe(expected);
    });

    it("mientras el roster no llega el estado es pending", () => {
        expect(ctx("MEMBER", null).state).toBe("pending");
    });
});
