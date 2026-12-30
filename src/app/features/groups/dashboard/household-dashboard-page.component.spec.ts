import { HttpTestingController, type TestRequest } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { Title } from "@angular/platform-browser";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import type { GlobalRole } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { ANA_ID, group, GROUP_ID, LUIS_ID, member, OTHER_GROUP_ID, trio } from "@app/core/groups/group-fixtures";
import type { Member } from "@app/core/groups";
import { HeaderContext, HeaderRefresh, ModalOutcome, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { baseProviders, failure, flushActive, GROUPS_URL, resetBody, settle, testAuth, API } from "../groups-testing";
import { apiExpense, budgetReport, budgetRow, expensesPage } from "./dashboard-testing";
import { HouseholdDashboardPageComponent } from "./household-dashboard-page.component";

const GROUP_URL = `${GROUPS_URL}/${GROUP_ID}`;
const MEMBERS_URL = `${GROUP_URL}/miembros`;
const BALANCE_BASE = `${API}/grupos/${GROUP_ID}`;

interface Options {
    role?: GlobalRole;
    me?: string;
    url?: string;
    members?: Member[];
}

async function setup(options: Options = {}) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                ...[
                    "grupo",
                    "gastos-grupo",
                    "balances",
                    "deudas",
                    "liquidaciones",
                    "presupuestos",
                    "reportes-hogar",
                ].map((path) => ({ path, children: [] })),
                { path: "grupo/:id/ajustes", children: [] },
                { path: "grupo/:id", component: HouseholdDashboardPageComponent },
            ]),
            ...baseProviders(testAuth(options.role ?? "MEMBER", options.me ?? ANA_ID), vi.fn()),
            { provide: NOW, useValue: () => new Date("2026-12-30T18:00:00.000Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(options.url ?? `/grupo/${GROUP_ID}`);
    const el = harness.fixture.nativeElement as HTMLElement;
    return { harness, fixture: harness.fixture, http, el, router: TestBed.inject(Router) };
}

type Env = Awaited<ReturnType<typeof setup>>;

const take = (env: Env, url: string): TestRequest => env.http.expectOne((r) => r.url === url);

const RECENT = [
    apiExpense({
        id: "e-1",
        paidBy: ANA_ID,
        amountInCents: 284000,
        description: "Supermercado Chedraui",
        shares: [
            [ANA_ID, 71000],
            [LUIS_ID, 213000],
        ],
    }),
];

function answers(patch: { nets?: number; loans?: number; debts?: [number, number] } = {}) {
    return {
        expenses: expensesPage(RECENT, 14),
        budgets: budgetReport([budgetRow({ usedPercent: 82.5, consumedInCents: 784000, limitInCents: 950000 })], {
            limit: 2500000,
            consumed: 1850000,
            percent: 74,
        }),
        nets: { data: [{ userId: ANA_ID, netInCents: patch.nets ?? 125000 }] },
        plan: { data: [{ debtorId: LUIS_ID, creditorId: ANA_ID, amountInCents: 89500 }] },
        direct: { data: [{ debtorId: LUIS_ID, creditorId: ANA_ID, amountInCents: 89500 }] },
        debts: patch.debts ?? ([1, 0] as [number, number]),
        loans: { data: [], page: 1, limit: 100, total: patch.loans ?? 2, totalPages: 1 },
    };
}

async function flushBlocks(env: Env, month = "2026-12", data = answers(), withLoans = true) {
    const expenses = take(env, `${API}/gastos`);
    expect(expenses.request.params.get("mes")).toBe(month);
    expect(expenses.request.params.get("limit")).toBe("5");
    expect(expenses.request.params.get("grupo")).toBe(GROUP_ID);
    expenses.flush(data.expenses);
    take(env, `${API}/reportes/gasto-vs-presupuesto`).flush({ data: data.budgets });
    take(env, `${BALANCE_BASE}/balances`).flush(data.nets);
    take(env, `${BALANCE_BASE}/deudas`).flush(data.plan);
    take(env, `${BALANCE_BASE}/balance`).flush(data.direct);
    const debts = env.http.match((r) => r.url === `${API}/deudas-hogar`);
    expect(debts.map((r) => r.request.params.get("estado"))).toEqual(["ACTIVE", "DISPUTED"]);
    debts.forEach((request, index) => {
        request.flush({ data: [], page: 1, limit: 1, total: data.debts[index], totalPages: 1 });
    });
    if (withLoans) {
        const loans = take(env, `${API}/prestamos`);
        expect(loans.request.params.get("estado")).toBe("ACTIVE");
        loans.flush(data.loans);
    }
    await settle(env.fixture);
}

async function open(options: Options = {}, data = answers()) {
    const env = await setup(options);
    await flushActive(env.http, [group()]);
    take(env, GROUP_URL).flush(group());
    take(env, MEMBERS_URL).flush({ data: options.members ?? trio() });
    await flushBlocks(env, "2026-12", data);
    return env;
}

const text = (env: Env, testid: string) => spacedText(query(env.el, `[data-testid='${testid}']`));
const exists = (env: Env, testid: string) => env.el.querySelector(`[data-testid='${testid}']`) !== null;
const toasts = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message);

afterEach(() => {
    resetBody();
});

describe("panel del hogar", () => {
    it("pinta la cabecera con miembros, acciones y el título de la pestaña", async () => {
        const env = await open();
        expect(query(env.el, "h1").textContent.trim()).toBe("Familia Gómez");
        expect(text(env, "dashboard-header")).toContain("Hogar · Grupo familiar");
        expect(text(env, "dashboard-header")).toContain("Activo");
        expect(text(env, "header-meta")).toBe("3 miembros · División equitativa por defecto");
        const names = [...env.el.querySelectorAll("[role='group'] [title]")].map((item) => item.getAttribute("title"));
        expect(names).toHaveLength(3);
        expect(names).toContain("Ana Gómez");
        expect(query(env.el, "[data-testid='household-settings']").getAttribute("href")).toBe(
            `/grupo/${GROUP_ID}/ajustes`,
        );
        expect(query(env.el, "[data-testid='settle-balance']").getAttribute("href")).toBe("/liquidaciones");
        expect(query(env.el, "[data-testid='register-expense']").getAttribute("href")).toContain("gasto-grupo/nuevo");
        expect(query(env.el, "[data-testid='back-to-groups']").getAttribute("href")).toBe("/grupo");
        expect(TestBed.inject(Title).getTitle()).toBe("Familia Gómez · Zaldeo");
        expect(TestBed.inject(HeaderContext).value()).toMatchObject({ title: "Familia Gómez", backLink: "/grupo" });
    });

    it("muestra las cuatro cifras", async () => {
        const env = await open();
        expect(text(env, "figure-expense")).toContain("Gasto total del hogar");
        expect(text(env, "figure-expense")).toContain("$2,840.00 14 gastos en diciembre");
        expect(query(env.el, "[data-testid='figure-expense']").getAttribute("href")).toBe(
            "/reportes-hogar?vista=distribucion&periodo=mes&mes=2026-12",
        );
        expect(text(env, "figure-net")).toContain("+$1,250.00 A tu favor por cobrar");
        expect(text(env, "figure-budget")).toContain("74%");
        expect(text(env, "figure-budget")).toContain("$25,000.00");
        expect(query(env.el, "[data-testid='figure-budget'] [role='progressbar']").getAttribute("aria-label")).toBe(
            "74% del presupuesto familiar usado",
        );
        expect(text(env, "figure-commitments")).toContain("3 activos");
        expect(text(env, "commitments-link")).toContain("1 deuda hogar · 2 préstamos");
        expect(query(env.el, "[data-testid='commitments-link']").getAttribute("href")).toBe("/deudas");
    });

    it("muestra gastos, plan y presupuestos con sus enlaces", async () => {
        const env = await open();
        const expenses = text(env, "dashboard-expenses");
        expect(expenses).toContain("Movimientos recientes divididos entre Familia Gómez");
        expect(expenses).toContain("Supermercado Chedraui Pagó Ana Gómez · 24 dic · Despensa");
        expect(expenses).toContain("A tu favor +$2,130.00");
        expect(query(env.el, "[data-testid='view-expenses']").getAttribute("href")).toBe("/gastos-grupo?mes=2026-12");
        expect(query(env.el, "[data-testid='dashboard-expenses'] li a").getAttribute("href")).toBe("/gastos-grupo/e-1");
        expect(text(env, "plan-pair")).toBe("Luis → Ana Gómez");
        expect(text(env, "plan-amount")).toBe("$895.00");
        // Ana es la acreedora y no gestiona a otros salvo como administradora del hogar.
        expect(query(env.el, "[data-testid='plan-settle']").getAttribute("href")).toContain("monto=89500");
        expect(text(env, "budget-row")).toContain("Despensa y hogar $7,840 / $9,500 82% usado. Cerca del límite");
    });

    it("activa el hogar al abrirlo y lo avisa", async () => {
        const env = await setup();
        await flushActive(env.http, [group({ id: OTHER_GROUP_ID, name: "Casa de playa" }), group()]);
        take(env, GROUP_URL).flush(group());
        await settle(env.fixture);
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(GROUP_ID);
        expect(toasts()).toEqual(["Hogar activo: Familia Gómez"]);
    });

    it("sin ser miembro no muestra neto ni ofrece registrar", async () => {
        const env = await open({ members: [member(LUIS_ID, "GROUP_ADMIN")] }, { ...answers(), nets: { data: [] } });
        expect(text(env, "figure-net")).toContain("— No participas en este hogar");
        expect(exists(env, "register-expense")).toBe(false);
    });

    it("para un lector no ofrece registrar ni liquidar, pero sí la lista de liquidaciones", async () => {
        const env = await open({ role: "READER" });
        expect(exists(env, "register-expense")).toBe(false);
        expect(exists(env, "plan-settle")).toBe(false);
        expect(query(env.el, "[data-testid='plan-detail']").getAttribute("href")).toBe("/balances");
        expect(exists(env, "settle-balance")).toBe(true);
    });

    it("presenta los vacíos sin inventar cifras", async () => {
        const env = await open(
            {},
            {
                ...answers({ loans: 0, debts: [0, 0] }),
                expenses: expensesPage([]),
                budgets: budgetReport([], { limit: 0, consumed: 0, percent: null }),
                plan: { data: [] },
                direct: { data: [] },
            },
        );
        expect(text(env, "expenses-empty")).toBe("Sin gastos en diciembre");
        expect(text(env, "plan-empty")).toBe("Nada por liquidar");
        expect(text(env, "budgets-empty")).toBe("Sin presupuestos en diciembre");
        expect(text(env, "no-budget")).toBe("Sin presupuesto");
        expect(exists(env, "budget-percent")).toBe(false);
        expect(text(env, "figure-commitments")).toContain("0 activos");
    });

    it("carga con esqueleto por bloque y cada uno falla y reintenta por separado", async () => {
        const env = await setup();
        await flushActive(env.http, [group()]);
        take(env, GROUP_URL).flush(group());
        take(env, MEMBERS_URL).flush({ data: trio() });
        await settle(env.fixture);
        expect(env.el.querySelectorAll("zx-figure-status [role='status']").length).toBeGreaterThanOrEqual(3);
        expect(env.el.querySelectorAll("zx-skeleton").length).toBeGreaterThanOrEqual(3);

        const data = answers();
        const down = failure(503, "service_unavailable");
        take(env, `${API}/gastos`).flush(down.body, down.init);
        const large = failure(422, "unprocessable_entity");
        take(env, `${API}/reportes/gasto-vs-presupuesto`).flush(large.body, large.init);
        take(env, `${BALANCE_BASE}/balances`).flush(data.nets);
        take(env, `${BALANCE_BASE}/deudas`).flush(data.plan);
        take(env, `${BALANCE_BASE}/balance`).flush(data.direct);
        env.http
            .match((r) => r.url === `${API}/deudas-hogar`)
            .forEach((r) => {
                r.flush({ data: [], page: 1, limit: 1, total: 0, totalPages: 1 });
            });
        take(env, `${API}/prestamos`).flush(data.loans);
        await settle(env.fixture);

        expect(text(env, "figure-net")).toContain("+$1,250.00");
        expect(text(env, "figure-expense")).not.toContain("$0.00");
        expect(text(env, "figure-expense")).toContain("El servicio no está disponible");
        expect(text(env, "dashboard-budgets")).toContain("Hay demasiados datos para este periodo");
        expect(text(env, "figure-budget")).toContain("Hay demasiados datos para este periodo");
        expect(text(env, "plan-pair")).toContain("Ana Gómez");

        const retry = [...query(env.el, "[data-testid='dashboard-expenses']").querySelectorAll("button")].find((b) =>
            b.textContent.includes("Reintentar"),
        );
        retry?.click();
        await settle(env.fixture);
        take(env, `${API}/gastos`).flush(data.expenses);
        await settle(env.fixture);
        expect(text(env, "figure-expense")).toContain("$2,840.00");
    });

    it("con un 403 o 404 del hogar muestra «no encontrado» y lo retira", async () => {
        const env = await setup();
        await flushActive(env.http, [group()]);
        const gone = failure(404, "not_found");
        take(env, GROUP_URL).flush(gone.body, gone.init);
        await settle(env.fixture);
        expect(env.el.textContent).toContain("No encontramos este grupo");
        expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
        expect(exists(env, "household-period")).toBe(false);
    });

    it("con un identificador que no es válido no pide nada del hogar", async () => {
        const env = await setup({ url: "/grupo/abc" });
        await settle(env.fixture);
        env.http.expectNone(`${GROUPS_URL}/abc`);
        expect(env.el.textContent).toContain("No encontramos este grupo");
    });

    it("cambiar de mes queda en la dirección y solo vuelve a pedir lo mensual", async () => {
        const env = await open();
        const select = query(env.el, "[data-testid='household-period']") as HTMLSelectElement;
        expect(select.options).toHaveLength(12);
        select.value = "2026-11";
        select.dispatchEvent(new Event("change"));
        await settle(env.fixture);
        expect(env.router.url).toBe(`/grupo/${GROUP_ID}?mes=2026-11`);
        const expenses = take(env, `${API}/gastos`);
        expect(expenses.request.params.get("mes")).toBe("2026-11");
        const budgets = take(env, `${API}/reportes/gasto-vs-presupuesto`);
        expect(budgets.request.params.get("mes")).toBe("2026-11");
        env.http.verify();
        expenses.flush(expensesPage([]));
        budgets.flush({ data: budgetReport([], { limit: 0, consumed: 0, percent: null }) });
        await settle(env.fixture);
        expect(text(env, "figure-expense")).toContain("0 gastos en noviembre");
        expect(text(env, "figure-net")).toContain("+$1,250.00");
        expect(TestBed.inject(Title).getTitle()).toBe("Familia Gómez · Zaldeo");
    });

    it("respeta el mes de la dirección", async () => {
        const env = await setup({ url: `/grupo/${GROUP_ID}?mes=2026-10` });
        const expenses = take(env, `${API}/gastos`);
        expect(expenses.request.params.get("mes")).toBe("2026-10");
    });

    it("descarta la respuesta tardía de un mes anterior", async () => {
        const env = await setup();
        await flushActive(env.http, [group()]);
        take(env, GROUP_URL).flush(group());
        const stale = take(env, `${API}/gastos`);
        await env.router.navigateByUrl(`/grupo/${GROUP_ID}?mes=2026-11`);
        await settle(env.fixture);
        const fresh = take(env, `${API}/gastos`);
        fresh.flush(expensesPage([], 0));
        stale.flush(expensesPage(RECENT, 14));
        await settle(env.fixture);
        expect(text(env, "figure-expense")).toContain("0 gastos en noviembre");
    });

    it("recarga sin esqueleto tras guardar un gasto, una liquidación o pulsar «Actualizar»", async () => {
        const env = await open();
        TestBed.inject(ModalOutcome).emit({ type: "expense-saved", id: "x" });
        await settle(env.fixture);
        expect(env.el.querySelectorAll("zx-skeleton, zx-figure-status")).toHaveLength(0);
        await flushBlocks(env, "2026-12", answers({ nets: 500 }), false);
        expect(text(env, "figure-net")).toContain("+$5.00");

        TestBed.inject(ModalOutcome).emit({ type: "settlement-saved", id: "x" });
        await settle(env.fixture);
        take(env, `${BALANCE_BASE}/balances`).flush({ data: [{ userId: ANA_ID, netInCents: 0 }] });
        take(env, `${BALANCE_BASE}/deudas`).flush({ data: [] });
        take(env, `${BALANCE_BASE}/balance`).flush({ data: [] });
        env.http.verify();
        await settle(env.fixture);
        expect(text(env, "plan-empty")).toBe("Nada por liquidar");

        const refresh = TestBed.inject(HeaderRefresh);
        expect(refresh.label()).toBe("Actualizar saldos");
        refresh.run();
        await settle(env.fixture);
        expect(refresh.busy()).toBe(true);
        take(env, GROUP_URL).flush(group());
        take(env, MEMBERS_URL).flush({ data: trio() });
        await flushBlocks(env);
        expect(refresh.busy()).toBe(false);
    });
    it("un 403 en un bloque vuelve a pedir el hogar y, si ya no es accesible, lo retira", async () => {
        const env = await setup();
        await flushActive(env.http, [group()]);
        take(env, GROUP_URL).flush(group());
        const denied = failure(403, "forbidden");
        take(env, `${API}/gastos`).flush(denied.body, denied.init);
        await settle(env.fixture);
        take(env, GROUP_URL).flush(denied.body, denied.init);
        await settle(env.fixture);
        expect(env.el.textContent).toContain("No encontramos este grupo");
        expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
    });

    it("con muchos miembros limita los avatares y resume el resto", async () => {
        const many = Array.from({ length: 11 }, (_, index) =>
            member(`00000000-0000-4000-8000-0000000000${String(10 + index)}`, "MEMBER"),
        );
        const env = await open({ members: many });
        const stack = query(env.el, "[role='group']");
        expect(stack.querySelectorAll("[title]")).toHaveLength(9);
        expect(stack.textContent).toContain("+3");
        expect(text(env, "header-meta")).toContain("11 miembros");
    });
});
