import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import type { GlobalRole } from "@app/core/auth";
import { BUDGETS_ROUTES } from "./budgets.routes";
import { HOUSEHOLD_REPORTS_ROUTES } from "./household-reports.routes";
import { REPORTS_ROUTES } from "./reports.routes";
import { contextFor, roleStateOf } from "./reports-context";
import type { MemberDirectory } from "@app/core/groups";
import { ANA_ID, GROUP_ID } from "@app/core/groups/group-fixtures";

describe("rutas de F22", () => {
    it("presupuestos: lista y redirección del alta antes del comodín", () => {
        expect(BUDGETS_ROUTES.map((route) => route.path)).toEqual(["", "nuevo", "**"]);
        expect(BUDGETS_ROUTES[0]?.title).toBe("Presupuestos · Zaldeo");
        expect(BUDGETS_ROUTES[0]?.providers).toHaveLength(1);
        expect(BUDGETS_ROUTES[1]?.component).toBeUndefined();
        expect(BUDGETS_ROUTES[2]?.redirectTo).toBe("");
    });

    it.each([
        ["/presupuestos/nuevo", "/presupuestos(modal:presupuesto/nuevo)"],
        ["/presupuestos/nuevo?categoria=abc", "/presupuestos(modal:presupuesto/nuevo;categoria=abc)"],
    ])("R3: el enlace anterior %s abre el modal", async (from, to) => {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([
                    { path: "presupuesto", outlet: "modal", children: [{ path: "nuevo", children: [] }] },
                    {
                        path: "presupuestos",
                        children: [{ path: "", pathMatch: "full", children: [] }, BUDGETS_ROUTES[1] ?? { path: "x" }],
                    },
                ]),
            ],
        });
        const router = TestBed.inject(Router);
        await router.navigateByUrl(from);
        expect(router.url).toBe(to);
    });

    it.each([
        ["mis reportes", REPORTS_ROUTES, "Mis reportes · Zaldeo"],
        ["reportes del hogar", HOUSEHOLD_REPORTS_ROUTES, "Reportes del hogar · Zaldeo"],
    ])("%s: una sola ruta con título y estado de alcance de ruta", (_name, routes, title) => {
        expect(routes.map((route) => route.path)).toEqual(["", "**"]);
        expect(routes[0]?.title).toBe(title);
        expect(routes[0]?.providers).toHaveLength(1);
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
        ["SYSTEM_ADMIN", "GROUP_ADMIN", true],
        ["SYSTEM_ADMIN", "MEMBER", false],
        ["SYSTEM_ADMIN", "READER", false],
        ["SYSTEM_ADMIN", null, false],
        ["MEMBER", null, false],
    ] as const)("rol global %s y de grupo %s → canWrite %s", (role, groupRole, expected) => {
        expect(ctx(role, groupRole).context.canWrite).toBe(expected);
    });

    it("mientras el roster no llega el estado es pending", () => {
        expect(ctx("MEMBER", null).state).toBe("pending");
    });
});
