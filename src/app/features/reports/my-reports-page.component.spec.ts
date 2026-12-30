import { ActiveGroup } from "@app/core/groups";
import { TestBed } from "@angular/core/testing";
import { group, GROUP_ID } from "@app/core/groups/group-fixtures";
import { emptyPersonal, monthlyReport, personalBalanceReport, personalDistributionReport } from "./reports-fixtures";
import {
    byTestId,
    flushGroups,
    open,
    params,
    PERSONAL_URLS,
    must,
    resetBody,
    settle,
    setup,
    text,
    answer,
    type Env,
    type Replies,
    type Table,
} from "./reports-testing";

const personalTable = (): Table => ({
    mensual: { url: PERSONAL_URLS.mensual, fallback: { data: monthlyReport() } },
    balance: { url: PERSONAL_URLS.balance, fallback: { data: personalBalanceReport() } },
    distribucion: { url: PERSONAL_URLS.distribucion, fallback: { data: personalDistributionReport() } },
});

const openReports = (url = "/reportes", replies: Replies = {}) => open(url, personalTable(), {}, replies);

// Ninguna vista propia carga los hogares: se piden aquí para poder observar el activo.
async function loadHouseholds(env: Awaited<ReturnType<typeof openReports>>) {
    const active = TestBed.inject(ActiveGroup);
    await flushGroups(env);
    expect(active.activeId()).toBe(GROUP_ID);
    return active;
}

async function openWithoutHouse(url: string) {
    const env = await setup({ url });
    await flushGroups(env, []);
    await answer(env, personalTable());
    return env;
}

const requestsTo = (env: Pick<Env, "http">, url: string) => env.http.match((r) => r.url === url);
const tab = (env: Pick<Env, "el">, label: string) =>
    must([...env.el.querySelectorAll<HTMLElement>("[role='tab']")].find((t) => text(t) === label));

afterEach(() => {
    resetBody();
});

describe("Mis reportes: separación (R1, R3, R4)", () => {
    it("tres vistas propias, sin hogar, presupuestos, exportación ni cifras del hogar", async () => {
        const env = await openReports();
        expect([...env.el.querySelectorAll("[role='tab']")].map((t) => text(t))).toEqual([
            "Mensual",
            "Balance",
            "Distribución",
        ]);
        expect(text(env.el.querySelector("h1"))).toBe("Mis reportes");
        expect(text(byTestId(env, "help"))).toBe("Cifras de tus cuentas. Solo tú las ves.");
        expect(byTestId(env, "kicker")).toBeNull();
        expect(byTestId(env, "back-to-group")).toBeNull();
        expect(env.el.querySelector("zx-export-actions")).toBeNull();
        for (const hidden of ["Presupuestos", "Hogar ·", "Volver al grupo", "Por persona"]) {
            expect(text(env.el)).not.toContain(hidden);
        }
        expect(params(must(must(env.seen["mensual"])[0]))).toEqual({ mes: "2026-12" });
    });

    it("ninguna vista pide con grupo ni carga el roster, y cambiar de hogar no toca lo mostrado", async () => {
        const env = await openReports();
        const active = await loadHouseholds(env);
        for (const label of ["Balance", "Distribución"]) {
            tab(env, label).click();
            await settle(env.fixture);
            await answer(env, personalTable());
        }
        active.upsert(group({ id: "otro", name: "Otra casa" }));
        active.select("otro");
        await settle(env.fixture);
        active.drop("otro");
        active.drop(GROUP_ID);
        await settle(env.fixture);
        expect(requestsTo(env, PERSONAL_URLS.distribucion)).toHaveLength(0);
        expect(env.urls.filter((url) => url.includes("grupo=") || url.includes("/miembros"))).toEqual([]);
        expect(env.el.querySelector("zx-my-distribution zx-donut-chart")).not.toBeNull();
    });

    it("un 403 en una vista propia no retira ningún hogar", async () => {
        const env = await openReports("/reportes?vista=balance", { balance: "hold" });
        const active = await loadHouseholds(env);
        await answer(env, personalTable(), { balance: { fail: 403, code: "forbidden" } });
        expect(active.activeId()).toBe(GROUP_ID);
        expect(env.el.querySelector("zx-my-balance zx-error-state")).not.toBeNull();
    });
});

describe("Mis reportes: sin hogar (R7)", () => {
    it.each([
        ["/reportes", "zx-report-monthly [data-testid='monthly-stats']"],
        ["/reportes?vista=balance", "[data-testid='balance-personal']"],
        ["/reportes?vista=distribucion", "[data-testid='dist-personal'] zx-donut-chart"],
    ])("%s funciona sin pertenecer a ningún hogar", async (url, selector) => {
        const env = await openWithoutHouse(url);
        expect(env.el.querySelector(selector)).not.toBeNull();
        expect(env.urls.filter((request) => request.includes("grupo="))).toEqual([]);
    });
});

describe("Mis reportes: dirección y periodo (R5, R6, R16)", () => {
    it("el enlace anterior de Analítica va a los reportes del hogar conservando periodo y mes", async () => {
        const env = await setup({ url: "/reportes?vista=analitica&periodo=6m" });
        expect(env.router.url).toBe("/reportes-hogar?vista=analitica&periodo=6m");
        resetBody();
        const withMonth = await setup({ url: "/reportes?vista=analitica&mes=2026-09" });
        expect(withMonth.router.url).toBe("/reportes-hogar?vista=analitica&mes=2026-09");
        resetBody();
        const inApp = await openReports();
        await inApp.router.navigateByUrl("/reportes?vista=analitica");
        expect(inApp.router.url).toBe("/reportes-hogar?vista=analitica");
    });

    it("cualquier otra vista abre Mis reportes y una ajena cae en Mensual", async () => {
        const env = await openReports("/reportes?vista=otra");
        expect(env.router.url).toBe("/reportes");
        expect(env.el.querySelectorAll("zx-report-monthly")).toHaveLength(1);
    });

    it("el balance no lleva selector de periodo ni lo envía, y muestra la hora de la respuesta", async () => {
        const env = await openReports("/reportes?vista=balance&periodo=6m");
        expect(env.el.querySelector("zx-period-picker")).toBeNull();
        expect(byTestId(env, "effective-period")).toBeNull();
        expect(params(must(must(env.seen["balance"])[0]))).toEqual({});
        expect(text(byTestId(env, "updated-at"))).toMatch(/^Actualizado a las \d{2}:\d{2}$/);
    });

    it.each([
        ["mes", { mes: "2026-12" }],
        ["3m", { from: "2026-10-01T00:00:00-06:00", to: "2027-01-01T00:00:00-06:00" }],
        ["12m", { from: "2026-01-01T00:00:00-06:00", to: "2027-01-01T00:00:00-06:00" }],
    ])("la distribución propia con periodo %s manda %j", async (period, expected) => {
        const env = await openReports(`/reportes?vista=distribucion&periodo=${period}`);
        expect(params(must(must(env.seen["distribucion"])[0]))).toEqual(expected);
        expect(env.el.querySelector("zx-period-picker")).not.toBeNull();
    });

    it("con una ventana el mensual lo dice y pide el mes en curso", async () => {
        const env = await openReports("/reportes?periodo=12m");
        expect(text(byTestId(env, "monthly-window-note"))).toBe(
            "El reporte mensual es de un solo mes; se muestra el mes en curso.",
        );
        expect(params(must(must(env.seen["mensual"])[0]))).toEqual({ mes: "2026-12" });
    });

    it("el selector de mes acota la ventana de −60 a +1 mes con aria-disabled", async () => {
        const low = await openReports("/reportes?mes=2021-12");
        expect(byTestId(low, "month-previous")?.getAttribute("aria-disabled")).toBe("true");
        expect(byTestId(low, "month-next")?.getAttribute("aria-disabled")).toBeNull();
        resetBody();
        const high = await openReports("/reportes?mes=2027-01");
        expect(byTestId(high, "month-next")?.getAttribute("aria-disabled")).toBe("true");
        resetBody();
        const clamped = await openReports("/reportes?mes=1999-01");
        await settle(clamped.fixture);
        expect(clamped.router.url).toBe("/reportes?mes=2021-12");
    });

    it("«Actualizar» repite solo la vista visible y conserva lo mostrado", async () => {
        const env = await openReports("/reportes?vista=balance");
        must(byTestId(env, "refresh")).click();
        await settle(env.fixture);
        expect(env.el.querySelector("[data-testid='balance-personal']")).not.toBeNull();
        expect(requestsTo(env, PERSONAL_URLS.balance)).toHaveLength(1);
        expect(requestsTo(env, PERSONAL_URLS.mensual)).toHaveLength(0);
    });
});

describe("Mis reportes: estados (R9, R10)", () => {
    it.each(["mensual", "balance", "distribucion"] as const)(
        "%s: esqueleto al cargar y error con «Reintentar»",
        async (view) => {
            const url = view === "mensual" ? "/reportes" : `/reportes?vista=${view}`;
            const loading = await openReports(url, { [view]: "hold" });
            expect(loading.el.querySelector("#report-panel zx-skeleton")).not.toBeNull();
            resetBody();
            const failed = await openReports(url, { [view]: { fail: 500 } });
            expect([...failed.el.querySelectorAll("#report-panel button")].some((b) => text(b) === "Reintentar")).toBe(
                true,
            );
        },
    );

    it.each([
        [422, "unprocessable_entity", "Hay demasiados datos para este periodo. Elige un periodo más corto."],
        [429, "too_many_requests", "Reintentar"],
        [503, "service_unavailable", "El servidor está ocupado."],
        [504, "gateway_timeout", "El informe tardó demasiado. Inténtalo con un periodo más corto."],
    ])("la distribución propia con %i muestra su texto", async (status, code, message) => {
        const env = await openReports("/reportes?vista=distribucion", { distribucion: { fail: status, code } });
        expect(text(env.el)).toContain(message);
    });

    it("balance sin cuentas y distribución sin gastos lo dicen", async () => {
        const balance = await openReports("/reportes?vista=balance", {
            balance: { body: { data: { ...personalBalanceReport(), personal: emptyPersonal() } } },
        });
        expect(text(byTestId(balance, "no-accounts"))).toBe("Todavía no tienes cuentas.");
        expect(must(byTestId(balance, "balance-personal")).querySelector("zx-progress-bar")).toBeNull();
        expect(text(byTestId(balance, "credit-usage"))).toContain("—");
        resetBody();
        const spending = await openReports("/reportes?vista=distribucion", {
            distribucion: {
                body: { data: personalDistributionReport({ totalInCents: 0, byAccount: [], byCategory: [] }) },
            },
        });
        expect(text(byTestId(spending, "no-expenses"))).toBe("No tienes gastos en este periodo.");
        expect(spending.el.querySelector("zx-donut-chart")).toBeNull();
    });
});

describe("Balance propio (R5)", () => {
    it("lista cuentas de los tres tipos, crédito con límite y disponible, y las cifras", async () => {
        const env = await openReports("/reportes?vista=balance");
        const personal = must(byTestId(env, "balance-personal"));
        expect(text(personal.querySelector("h2"))).toBe("Tus cuentas");
        const rows = [...personal.querySelectorAll("tbody tr")].map((r) => text(r));
        expect(rows).toEqual([
            "Nómina Débito $25,000.00 — —",
            "Tarjeta azul Crédito -$2,450.00 $10,000.00 $7,550.00",
            "Cartera Efectivo $300.00 — —",
        ]);
        const html = text(personal);
        expect(html).toContain("Patrimonio neto +$21,650.00");
        expect(html).toContain("Por cobrar $800.00 de esto, $300.00 ya vence · $100.00 en préstamos en efectivo");
        expect(html).not.toContain("Luis");
        expect(personal.querySelector("zx-progress-bar")?.getAttribute("aria-valuenow")).toBe("24.5");
        expect(html).toContain("24.5 %");
    });
});

describe("Distribución propia (R6)", () => {
    it("total, gasto por cuenta y por categoría propia, con la nota de categorías", async () => {
        const env = await openReports("/reportes?vista=distribucion");
        const personal = must(byTestId(env, "dist-personal"));
        expect(text(personal)).toContain("Tus gastos por cuenta Cuenta Monto Porcentaje Nómina $2,000.00 100 %");
        expect(text(personal)).toContain("Tus gastos por categoría");
        expect(text(personal)).toContain("Supermercado");
        expect(text(must(personal.querySelector("zx-donut-chart")))).toContain("$2,000.00");
        expect(text(byTestId(env, "category-note"))).toBe("Usa tus categorías personales, que no son las del hogar.");
        expect(text(env.el)).not.toContain("Gasto del hogar");
    });
});

describe("Reporte mensual (R9)", () => {
    it("muestra las cifras con signo, los bloques condicionales y las categorías con etiqueta", async () => {
        const env = await openReports();
        const stats = text(byTestId(env, "monthly-stats"));
        expect(stats).toContain("Ingresos (sin transferencias) +$28,500.00");
        expect(stats).toContain("Gastos del mes -$5,970.00");
        expect(stats).toContain("Neto +$22,530.00");
        expect(stats).toContain("Abonos a tarjeta (no cuentan como gasto) $500.00");
        for (const hidden of [
            "Reembolsos recibidos",
            "Préstamos en efectivo",
            "Pagos de préstamos recibidos",
            "Neto tras reembolsos",
        ]) {
            expect(stats).not.toContain(hidden);
        }
        expect(text(byTestId(env, "private-note"))).toBe("Solo tú ves esto: son tus cuentas.");
        const chart = must(env.el.querySelector("zx-category-bars"));
        expect([...chart.querySelectorAll("tbody tr")].map((r) => text(r))).toEqual([
            "Supermercado $3,520.00",
            "Servicios $2,450.00",
        ]);
    });

    it("los montos distintos de cero hacen visibles los bloques condicionales", async () => {
        const env = await openReports("/reportes", {
            mensual: {
                body: {
                    data: monthlyReport({
                        reimbursementsInCents: 1000,
                        cashLoansInCents: 2000,
                        loanRepaymentsInCents: 3000,
                        netAfterReimbursementsInCents: 1,
                        netCashInCents: 4000,
                    }),
                },
            },
        });
        const stats = text(byTestId(env, "monthly-stats"));
        for (const shown of [
            "Reembolsos recibidos",
            "Préstamos en efectivo",
            "Pagos de préstamos recibidos",
            "Neto tras reembolsos",
            "Caja neta",
        ]) {
            expect(stats).toContain(shown);
        }
    });

    it("muestra por cuenta, abonos y tarjetas con su nota, sin «Por persona»", async () => {
        const env = await openReports();
        const tables = [...env.el.querySelectorAll("zx-report-table")].map((t) => text(t));
        expect(tables.some((t) => t.startsWith("Por cuenta Cuenta Tipo Ingresos Gastos Nómina Débito"))).toBe(true);
        expect(tables.some((t) => t.startsWith("Por persona"))).toBe(false);
        expect(tables.some((t) => t.startsWith("Abonos por tarjeta") && t.includes("2 abonos"))).toBe(true);
        expect(tables.some((t) => t.startsWith("Tarjetas") && t.includes("Sin límite"))).toBe(true);
        expect(text(byTestId(env, "cards-note"))).toBe("Deuda al momento de consultar, no al cierre del mes.");
        expect(env.el.textContent).not.toMatch(/@/);
    });

    it("todos los totales en cero muestran el vacío", async () => {
        const env = await openReports("/reportes", {
            mensual: {
                body: {
                    data: monthlyReport({
                        totalIncomeInCents: 0,
                        totalExpensesInCents: 0,
                        netInCents: 0,
                        netAfterReimbursementsInCents: 0,
                        netCashInCents: 0,
                        byCategory: [],
                        byAccount: [],
                        byPerson: [],
                        cards: [],
                        cardPayments: { totalInCents: 0, payments: [] },
                    }),
                },
            },
        });
        expect(text(env.el)).toContain("Todavía no tienes movimientos en este mes.");
    });
});

describe("Mensual: calca del mockup (F46 R1)", () => {
    it("las secciones de Mensual siguen el orden del mockup con sus títulos", async () => {
        const env = await openReports();
        const panel = must(env.el.querySelector("#report-panel"));
        expect([...panel.querySelectorAll("section")].map((s) => s.getAttribute("aria-label"))).toEqual([
            "Resumen de cuentas personales",
            "Gasto por categoría",
            "Por cuenta",
            "Abonos por tarjeta",
            "Tarjetas",
        ]);
        expect(panel.querySelectorAll("h2")).toHaveLength(4);
    });

    it("barras proporcionales al mayor gasto, ocultas al lector porque la tabla las repite", async () => {
        const env = await openReports();
        const bars = must(byTestId(env, "category-bars"));
        expect(bars.getAttribute("aria-hidden")).toBe("true");
        expect([...bars.querySelectorAll<HTMLElement>(".zx-chart-grow-y")].map((b) => b.style.height)).toEqual([
            "160px",
            "111px",
        ]);
        const table = must(must(env.el.querySelector("zx-category-bars")).querySelector("table"));
        expect([...table.querySelectorAll("thead th")].map((th) => text(th))).toEqual(["Categoría", "Monto"]);
    });

    it("ingresos en verde, gastos en rojo y el resto en neutro", async () => {
        const env = await openReports();
        const colour = (label: string) =>
            must(env.el.querySelector(`zx-stat[aria-label='${label}'] [data-testid='stat-value']`)).className;
        expect(colour("Ingresos (sin transferencias)")).toContain("text-success");
        expect(colour("Gastos del mes")).toContain("text-error");
        expect(colour("Neto")).toContain("text-success");
        expect(colour("Abonos a tarjeta (no cuentan como gasto)")).toContain("text-on-surface");
    });
});

describe("Privacidad (R15)", () => {
    it("ningún reporte guarda nada en el almacenamiento del navegador ni muestra correos", async () => {
        const setItem = vi.spyOn(Storage.prototype, "setItem");
        const env = await openReports("/reportes?vista=balance");
        expect(setItem).not.toHaveBeenCalled();
        expect(env.el.textContent).not.toMatch(/@[a-z]/i);
        setItem.mockRestore();
    });
});
