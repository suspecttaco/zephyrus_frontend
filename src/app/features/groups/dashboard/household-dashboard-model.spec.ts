import { resetFormat, setFormat } from "@app/shared";
import { apiExpense, budgetReport, budgetRow, PEOPLE_NAMES, investmentsPage, listsPage } from "./dashboard-testing";
import {
    budgetTotalView,
    budgetViews,
    expenseView,
    monthName,
    monthOptions,
    monthTitle,
    netView,
    planViews,
    resolveMonth,
    shareView,
    wholeMoney,
    wholePercent,
    activityLine,
    ago,
    investmentsLine,
    investmentsSummary,
    listsLine,
    listsSummary,
    loansLine,
} from "./household-dashboard-model";
import { DASHBOARD_PANEL_TEXTS as TEXTS } from "./dashboard-texts";

const nameOf = (id: string) => PEOPLE_NAMES[id] ?? id;
const NOW = new Date("2026-12-30T18:00:00.000Z");

afterEach(() => {
    resetFormat();
});

describe("periodo del panel", () => {
    it("ofrece el mes actual y los 11 anteriores, cruzando de año", () => {
        const options = monthOptions("2026-12");
        expect(options).toHaveLength(12);
        expect(options[0]).toEqual({ value: "2026-12", label: "Diciembre 2026" });
        expect(options[11]).toEqual({ value: "2026-01", label: "Enero 2026" });
        expect(monthOptions("2026-02")[2]).toEqual({ value: "2025-12", label: "Diciembre 2025" });
        expect(monthTitle("2026-03")).toBe("Marzo 2026");
        expect(monthName("2026-12")).toBe("diciembre");
    });

    it.each([
        [null, "2026-12"],
        ["", "2026-12"],
        ["2026-13", "2026-12"],
        ["hoy", "2026-12"],
        ["2027-01", "2026-12"],
        ["2025-12", "2026-12"],
        ["2026-01", "2026-01"],
        ["2026-12", "2026-12"],
    ])("resuelve ?mes=%s como %s", (param, expected) => {
        expect(resolveMonth(param, "2026-12")).toBe(expected);
    });
});

describe("netView", () => {
    const nets = [
        { userId: "a", netInCents: 125000 },
        { userId: "b", netInCents: -125000 },
        { userId: "c", netInCents: 0 },
    ];

    it.each([
        ["a", "+$1,250.00", TEXTS.netCredit, "credit"],
        ["b", "-$1,250.00", TEXTS.netDebit, "debit"],
        ["c", "$0.00", TEXTS.netEven, "even"],
        ["z", "—", TEXTS.netNone, "none"],
        [null, "—", TEXTS.netNone, "none"],
    ])("muestra el neto de %s", (id, value, note, tone) => {
        expect(netView(nets, id)).toMatchObject({ value, note, tone });
    });
});

describe("gastos recientes", () => {
    const expense = apiExpense({
        amountInCents: 284000,
        paidBy: "a",
        shares: [
            ["a", 71000],
            ["b", 142000],
            ["c", 71000],
        ],
    });

    it("quien pagó ve a favor lo que suman los demás", () => {
        expect(shareView(expense, "a")).toEqual({ text: "A tu favor +$2,130.00", tone: "credit" });
    });

    it("quien participa sin pagar ve su parte y el resto que no participa", () => {
        expect(shareView(expense, "b")).toEqual({ text: "Tu parte -$1,420.00", tone: "neutral" });
        expect(shareView(expense, "z")).toEqual({ text: "No participas", tone: "neutral" });
        expect(shareView(expense, null)).toEqual({ text: "No participas", tone: "neutral" });
    });

    it("compone quién pagó, el día en la zona del usuario y la categoría", () => {
        const view = expenseView(
            { ...expense, date: "2026-12-25T03:00:00.000Z", categoryName: "Despensa" },
            { myId: "a", now: NOW, timeZone: "America/Mexico_City", nameOf },
        );
        expect(view.meta).toBe("Pagó Ana Gómez · 24 dic · Despensa");
        expect(view.amount).toBe("$2,840.00");
        expect(view.icon).toBe("shopping_bag");
    });

    it("omite la categoría que el servidor no pudo resolver", () => {
        const view = expenseView(
            { ...expense, date: "2026-12-24T18:00:00.000Z", categoryName: "Unknown" },
            { myId: "a", now: NOW, timeZone: "America/Mexico_City", nameOf },
        );
        expect(view.meta).toBe("Pagó Ana Gómez · 24 dic");
    });
});

describe("plan del panel", () => {
    const plan = [
        { debtorId: "b", creditorId: "a", amountInCents: 89500 },
        { debtorId: "c", creditorId: "a", amountInCents: 35500 },
        { debtorId: "c", creditorId: "b", amountInCents: 25750 },
        { debtorId: "a", creditorId: "c", amountInCents: 100 },
    ];
    const direct = [
        { debtorId: "b", creditorId: "a", amountInCents: 89500 },
        { debtorId: "c", creditorId: "a", amountInCents: 30000 },
    ];
    const manager = { me: "a", canWrite: true, manager: true };

    it("toma tres pagos en el orden del servidor, con nombres y el monto saldable", () => {
        const views = planViews(plan, direct, manager, nameOf);
        expect(views.map((view) => view.pair)).toEqual([
            "Luis Pérez → Ana Gómez",
            "Rea Díaz → Ana Gómez",
            "Rea Díaz → Luis Pérez",
        ]);
        expect(views[0]).toMatchObject({ amount: "$895.00", mine: true, settle: { de: "b", a: "a", monto: 89500 } });
        // Saldo directo parcial: el modal se abre por lo que se puede saldar.
        expect(views[1].settle).toEqual({ de: "c", a: "a", monto: 30000 });
        // Sin saldo directo no hay botón de liquidar.
        expect(views[2]).toMatchObject({ mine: false, settle: null });
    });

    it("solo el deudor o un gestor pueden saldar, y nadie sin permiso de escritura", () => {
        const debtor = planViews(plan, direct, { me: "b", canWrite: true, manager: false }, nameOf);
        expect(debtor[0].settle).not.toBeNull();
        const creditor = planViews(plan, direct, { me: "a", canWrite: true, manager: false }, nameOf);
        expect(creditor[0].settle).toBeNull();
        const reader = planViews(plan, direct, { me: "b", canWrite: false, manager: false }, nameOf);
        expect(reader.every((view) => view.settle === null)).toBe(true);
        expect(planViews(plan, null, manager, nameOf).every((view) => view.settle === null)).toBe(true);
    });
});

describe("presupuesto del panel", () => {
    it("muestra el límite total y el porcentaje sin decimales", () => {
        expect(
            budgetTotalView(budgetReport([budgetRow({})], { limit: 2500000, consumed: 1850000, percent: 74 })),
        ).toEqual({ kind: "budget", limit: "$25,000.00", percent: "74%", value: 74, state: "normal" });
    });

    it("sin presupuestos no hay porcentaje", () => {
        expect(budgetTotalView(budgetReport([], { limit: 0, consumed: 0, percent: null }))).toEqual({ kind: "none" });
    });

    it("no redondea a 100 % sin estarlo ni a 100 % estando excedido", () => {
        expect(wholePercent(99.6, false)).toBe("99%");
        expect(wholePercent(100.01, true)).toBe("101%");
    });

    it("ordena por uso, deja tres y escribe sin centavos", () => {
        const views = budgetViews([
            budgetRow({ budgetId: "1", usedPercent: 59, consumedInCents: 440000, limitInCents: 750000 }),
            budgetRow({ budgetId: "2", usedPercent: 82.5, consumedInCents: 784099, limitInCents: 950000 }),
            budgetRow({ budgetId: "3", usedPercent: 10 }),
            budgetRow({ budgetId: "4", usedPercent: 130, exceeded: true }),
        ]);
        expect(views.map((view) => view.id)).toEqual(["4", "2", "1"]);
        expect(views.map((view) => view.state)).toEqual(["exceeded", "warning", "normal"]);
        expect(views[1].amounts).toBe("$7,840 / $9,500");
    });

    it("respeta la moneda del usuario", () => {
        setFormat({ locale: "es-MX", currency: "USD" });
        expect(wholeMoney(950000)).toBe("USD\u00a09,500");
    });
});

describe("textos con singular y plural", () => {
    it("cuenta gastos, compromisos y miembros", () => {
        expect(TEXTS.expenseCount(1, "diciembre")).toBe("1 gasto en diciembre");
        expect(TEXTS.expenseCount(14, "diciembre")).toBe("14 gastos en diciembre");
        expect(TEXTS.activeCount(1)).toBe("1 activo");
        expect(TEXTS.commitmentsLink(1, 2)).toBe("1 deuda hogar · 2 préstamos");
        expect(TEXTS.commitmentsLink(0, 1)).toBe("0 deudas hogar · 1 préstamo");
        expect(TEXTS.headerMeta(1)).toBe("1 miembro · División equitativa por defecto");
    });
});

describe("accesos del hogar", () => {
    const now = new Date("2026-12-30T18:00:00.000Z");

    it("suma los pendientes de las listas abiertas y distingue singular y vacío", () => {
        const summary = listsSummary(
            listsPage([
                [5, 1],
                [3, 3],
            ]),
        );
        expect(summary).toEqual({ open: 2, pending: 4 });
        expect(listsLine(summary)).toBe("2 listas activas · 4 pendientes");
        expect(listsLine({ open: 1, pending: 1 })).toBe("1 lista activa · 1 pendiente");
        expect(listsLine(listsSummary(listsPage([])))).toBe("Sin listas activas");
    });

    it("presenta el saldo pendiente de los préstamos", () => {
        expect(loansLine({ count: 1, remainingInCents: 50000 })).toBe("1 activo · $500.00");
        expect(loansLine({ count: 0, remainingInCents: 0 })).toBe("Sin préstamos activos");
    });

    it("suma lo aportado y los rendimientos y pondera el esperado por lo aportado", () => {
        const summary = investmentsSummary(
            investmentsPage([
                { name: "A", expectedReturn: 10, investedInCents: 300000, totalReturnInCents: 5000 },
                { name: "B", expectedReturn: 2, investedInCents: 100000, totalReturnInCents: -1000 },
                { name: "C", expectedReturn: null, investedInCents: 100000 },
            ]),
        );
        expect(summary).toEqual({ count: 3, name: null, valueInCents: 504000, expectedRate: 8 });
        expect(investmentsLine(summary)).toBe("$5,040.00 · +8% anual esperado");
    });

    it("con una sola inversión usa su nombre y omite el porcentaje que no hay", () => {
        const single = investmentsSummary(investmentsPage([{ name: "Cetes", investedInCents: 100000 }]));
        expect(single.name).toBe("Cetes");
        expect(investmentsLine(single)).toBe("$1,000.00");
        expect(investmentsLine(investmentsSummary(investmentsPage([])))).toBe("Sin inversiones");
        expect(investmentsLine({ ...single, expectedRate: -1.5 })).toContain("· -1.5% anual esperado");
    });

    it("sin aportes todavía conserva el rendimiento declarado", () => {
        const empty = investmentsSummary(investmentsPage([{ expectedReturn: 8.4 }]));
        expect(investmentsLine(empty)).toBe("$0.00 · +8.4% anual esperado");
    });

    it("escribe la antigüedad del último evento y los movimientos de hoy", () => {
        expect(ago("2026-12-30T17:59:40.000Z", now)).toBe("ahora");
        expect(ago("2026-12-30T17:55:00.000Z", now)).toBe("hace 5 min");
        expect(ago("2026-12-30T16:00:00.000Z", now)).toBe("hace 2 h");
        expect(ago("2026-12-27T18:00:00.000Z", now)).toBe("hace 3 días");
        expect(activityLine({ today: 1, lastAt: "2026-12-30T16:00:00.000Z" }, now)).toBe("1 movimiento hoy · hace 2 h");
        expect(activityLine({ today: 0, lastAt: null }, now)).toBe("Sin actividad todavía");
    });
});
