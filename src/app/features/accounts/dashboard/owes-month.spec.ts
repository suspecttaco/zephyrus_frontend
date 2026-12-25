import {
    card,
    emptySummary,
    fullSummary,
    ORO,
    overdueCard,
    payableCard,
    settledCard,
    upcoming,
} from "./dashboard-fixtures";
import type { DashboardCard, DashboardSummary, DashboardUpcomingItem } from "./dashboard-model";
import {
    buildOwesMonth,
    installmentCoverage,
    monthEndIso,
    monthSplit,
    requestDays,
    splitUpcoming,
    upcomingIncomplete,
    windowedSummary,
    withinWindow,
} from "./owes-month";

const installment = (patch: Partial<DashboardUpcomingItem> = {}) =>
    upcoming({
        kind: "INSTALLMENT",
        sourceId: "compra-1",
        description: "Televisión",
        dueDate: "2026-12-15",
        daysUntilDue: 3,
        amountInCents: 10_000,
        installmentNumber: 3,
        totalInstallments: 12,
        ...patch,
    });

function board(patch: Partial<DashboardSummary> = {}): DashboardSummary {
    const base = summaryOf([card({ dueThisMonthInCents: 330_000 })], 90_000);
    return { ...base, ...patch };
}

function summaryOf(cards: DashboardCard[], householdsInCents: number): DashboardSummary {
    const cardsInCents = cards.reduce((sum, item) => sum + item.dueThisMonthInCents, 0);
    const base = emptySummary();
    return emptySummary({
        owes: {
            ...base.owes,
            month: {
                month: "2026-12",
                cardsInCents,
                householdsInCents,
                totalInCents: cardsInCents + householdsInCents,
            },
            cards,
        },
    });
}

function expectCuadra(summary: DashboardSummary) {
    const split = monthSplit(summary);
    expect(split.householdsInCents + split.ownShareInCents + split.owedToMeInCents).toBe(split.totalInCents);
    expect(split.totalInCents).toBe(summary.owes.month.totalInCents);
    return split;
}

describe("monthSplit: Hogares + Tu parte + Te deben = cabecera", () => {
    it("(a) estado de 100 000 que vence este mes", () => {
        const split = expectCuadra(
            summaryOf([payableCard({ payableInCents: 100_000, dueThisMonthInCents: 100_000 })], 60_000),
        );
        expect(split).toEqual({
            statementInCents: 100_000,
            unbilledInCents: 0,
            noStatementInCents: 0,
            householdsInCents: 60_000,
            ownShareInCents: 100_000,
            owedToMeInCents: 0,
            totalInCents: 160_000,
        });
    });

    it("(b) estado vencido de un mes anterior: aporta su payable y la suma cuadra", () => {
        const split = expectCuadra(summaryOf([overdueCard()], 0));
        expect(split.ownShareInCents).toBe(90_000);
        expect(split.totalInCents).toBe(90_000);
    });

    it("(c) lo que te deben se topa con lo que vence: no excede el payable de la tarjeta", () => {
        const split = expectCuadra(
            summaryOf(
                [payableCard({ payableInCents: 100_000, dueThisMonthInCents: 100_000, owedToMeInCents: 400_000 })],
                0,
            ),
        );
        expect(split).toMatchObject({ ownShareInCents: 0, owedToMeInCents: 100_000 });
    });

    it("(d) tarjeta con todos los campos null: rige el saldo completo y también cuadra", () => {
        const split = expectCuadra(
            summaryOf([card({ dueThisMonthInCents: 250_000, owedToMeInCents: 50_000 })], 30_000),
        );
        expect(split).toMatchObject({ ownShareInCents: 200_000, owedToMeInCents: 50_000, totalInCents: 280_000 });
    });

    it("estado en cero con cargos posteriores: todo es gastado después del corte", () => {
        const split = expectCuadra(summaryOf([settledCard()], 0));
        expect(split).toMatchObject({ statementInCents: 0, unbilledInCents: 182_483, totalInCents: 182_483 });
    });

    it("suma todas las tarjetas, incluso las sin crédito usado o con monto en cero", () => {
        const split = expectCuadra(
            summaryOf(
                [
                    payableCard({ dueThisMonthInCents: 100_000, owedToMeInCents: 30_000 }),
                    overdueCard({ owedToMeInCents: 90_000 }),
                    settledCard({ owedToMeInCents: 10_000, unbilledInCents: 0, dueThisMonthInCents: 0 }),
                    card({ usedCreditInCents: 0, dueThisMonthInCents: 0 }),
                    card({ dueThisMonthInCents: 75_000, owedToMeInCents: 5_000 }),
                ],
                45_000,
            ),
        );
        expect(split).toEqual({
            statementInCents: 100_000 + 90_000,
            unbilledInCents: 0,
            noStatementInCents: 75_000,
            householdsInCents: 45_000,
            ownShareInCents: 70_000 + 0 + 70_000,
            owedToMeInCents: 30_000 + 90_000 + 5_000,
            totalInCents: 45_000 + 100_000 + 90_000 + 75_000,
        });
    });
});

describe("monthSplit: reparto por corte", () => {
    const parts = (summary: DashboardSummary) => {
        const { statementInCents, unbilledInCents, noStatementInCents, householdsInCents, totalInCents } =
            expectCuadra(summary);
        expect(statementInCents + unbilledInCents + noStatementInCents + householdsInCents).toBe(totalInCents);
        return { statementInCents, unbilledInCents, noStatementInCents, householdsInCents, totalInCents };
    };
    const closed = (payable: number, unbilled: number, due = payable + unbilled) =>
        payableCard({ payableInCents: payable, unbilledInCents: unbilled, dueThisMonthInCents: due });

    it("estado de 3,000.00 y 500.00 gastados después suman la cabecera", () => {
        expect(parts(summaryOf([closed(300_000, 50_000)], 0))).toEqual({
            statementInCents: 300_000,
            unbilledInCents: 50_000,
            noStatementInCents: 0,
            householdsInCents: 0,
            totalInCents: 350_000,
        });
    });

    it("sin estado, el saldo completo va a tarjetas sin corte", () => {
        expect(parts(summaryOf([card({ dueThisMonthInCents: 250_000 })], 0))).toMatchObject({
            statementInCents: 0,
            unbilledInCents: 0,
            noStatementInCents: 250_000,
        });
    });

    it("mezcla de tarjetas, hogares y lo que te deben: las cuatro partes suman la cabecera", () => {
        const summary = summaryOf(
            [
                { ...closed(300_000, 50_000), owedToMeInCents: 100_000 },
                card({ dueThisMonthInCents: 40_000, owedToMeInCents: 5_000 }),
            ],
            80_000,
        );
        expect(parts(summary)).toEqual({
            statementInCents: 300_000,
            unbilledInCents: 50_000,
            noStatementInCents: 40_000,
            householdsInCents: 80_000,
            totalInCents: 470_000,
        });
        expect(monthSplit(summary)).toMatchObject({ ownShareInCents: 285_000, owedToMeInCents: 105_000 });
    });

    it.each([0, -5_000])("con `due` %i la tarjeta no aporta a ninguna parte", (due) => {
        const summary = summaryOf([closed(0, 20_000, due), card({ dueThisMonthInCents: due })], 0);
        expect(monthSplit(summary)).toMatchObject({
            statementInCents: 0,
            unbilledInCents: 0,
            noStatementInCents: 0,
        });
    });

    it("lo gastado después se topa con `due` y el resto del corte no es negativo", () => {
        expect(parts(summaryOf([closed(0, 90_000, 60_000)], 0))).toMatchObject({
            statementInCents: 0,
            unbilledInCents: 60_000,
        });
    });
});

describe("buildOwesMonth: cabecera", () => {
    it("toma los totales del backend sin recalcular", () => {
        const view = buildOwesMonth(summaryOf([payableCard()], 60_000));
        expect(view).toMatchObject({ totalInCents: 310_000, cardsInCents: 250_000, householdsInCents: 60_000 });
    });
});

describe("buildOwesMonth: cuotas a plazos", () => {
    it("sin mensualidades en el mes no hay sección", () => {
        expect(buildOwesMonth(board()).installments).toBeNull();
        const nextMonth = board({
            upcoming: { windowDays: 30, truncated: false, items: [installment({ dueDate: "2027-01-05" })] },
        });
        expect(buildOwesMonth(nextMonth).installments).toBeNull();
    });

    it("junta las del mes por tarjeta, incluye las vencidas y deja fuera las de otros meses", () => {
        const items = [
            installment({ dueDate: "2026-12-10", daysUntilDue: -2, overdue: true, installmentNumber: 2 }),
            installment({ dueDate: "2026-12-15" }),
            installment({
                sourceId: "compra-2",
                accountId: ORO,
                accountName: "Oro",
                description: "Laptop",
                dueDate: "2026-12-20",
                amountInCents: 25_000,
            }),
            installment({ dueDate: "2027-01-15" }),
            upcoming(),
        ];
        const view = buildOwesMonth(board({ upcoming: { windowDays: 30, truncated: false, items } }));
        expect(view.installments).toMatchObject({ totalInCents: 45_000, count: 3 });
        expect(view.installments?.coverage).toEqual({ complete: true, throughDate: null });
    });

    it("las cuotas no cambian los totales del bloque", () => {
        const items = [installment()];
        const view = buildOwesMonth(board({ upcoming: { windowDays: 30, truncated: false, items } }));
        expect(view.totalInCents).toBe(420_000);
        expect(view.cardsInCents + view.householdsInCents).toBe(view.totalInCents);
    });
});

describe("monthEndIso", () => {
    it.each([
        ["2026-12", "2026-12-31"],
        ["2026-11", "2026-11-30"],
        ["2027-02", "2027-02-28"],
        ["2028-02", "2028-02-29"],
        ["2026-01", "2026-01-31"],
    ])("%s termina el %s", (month, end) => {
        expect(monthEndIso(month)).toBe(end);
    });
});

describe("requestDays", () => {
    it.each([
        [7, 30],
        [30, 30],
        [90, 90],
    ] as const)("elegir %i días pide %i", (selected, requested) => {
        expect(requestDays(selected)).toBe(requested);
    });
});

describe("withinWindow y windowedSummary", () => {
    const items = [
        upcoming({ daysUntilDue: 7, description: "borde" }),
        upcoming({ daysUntilDue: 8, description: "fuera" }),
        upcoming({ daysUntilDue: -3, overdue: true, description: "vencida" }),
        upcoming({ kind: "DEBT", dueDate: null, daysUntilDue: null, description: "sin fecha" }),
    ];

    it.each([
        [7, ["borde", "vencida", "sin fecha"]],
        [30, ["borde", "fuera", "vencida", "sin fecha"]],
    ])("con %i días conserva %j", (days, names) => {
        expect(withinWindow(items, days).map((item) => item.description)).toEqual(names);
    });

    it("windowedSummary solo cambia los pagos próximos", () => {
        const summary = fullSummary({ upcoming: { windowDays: 30, truncated: false, items } });
        const windowed = windowedSummary(summary, 7);
        expect(windowed.upcoming.items).toHaveLength(3);
        expect(windowed.owes).toBe(summary.owes);
        expect(windowed.upcoming.windowDays).toBe(30);
    });
});

describe("installmentCoverage", () => {
    const upcomingOf = (patch: Partial<DashboardSummary["upcoming"]>): DashboardSummary["upcoming"] => ({
        windowDays: 30,
        truncated: false,
        items: [],
        ...patch,
    });

    it("sin truncar la cobertura es completa", () => {
        expect(installmentCoverage(upcomingOf({}), "2026-12-12", "2026-12-31")).toEqual({
            complete: true,
            throughDate: null,
        });
    });

    it("truncado antes de fin de mes: completa hasta el día anterior a la última fila con fecha", () => {
        const items = [installment({ dueDate: "2026-12-20" })];
        expect(installmentCoverage(upcomingOf({ truncated: true, items }), "2026-12-12", "2026-12-31")).toEqual({
            complete: false,
            throughDate: "2026-12-19",
        });
    });

    it("truncado pero con la última fila fuera del mes: el mes está cubierto", () => {
        const items = [installment({ dueDate: "2027-01-03" })];
        expect(installmentCoverage(upcomingOf({ truncated: true, items }), "2026-12-12", "2026-12-31").complete).toBe(
            true,
        );
    });

    it("truncado con la última fila conservada sin fecha (DEBT): todas las fechadas están", () => {
        const items = [installment({ dueDate: "2026-12-20" }), upcoming({ kind: "DEBT", dueDate: null })];
        expect(installmentCoverage(upcomingOf({ truncated: true, items }), "2026-12-12", "2026-12-31").complete).toBe(
            true,
        );
    });

    it("una ventana más corta que el mes declara hasta dónde llega", () => {
        expect(installmentCoverage(upcomingOf({ windowDays: 7 }), "2026-12-12", "2026-12-31")).toEqual({
            complete: false,
            throughDate: "2026-12-19",
        });
    });

    it("la fila de cuotas lleva la cobertura parcial cuando la lista llegó truncada", () => {
        const items = [installment({ dueDate: "2026-12-15" }), installment({ dueDate: "2026-12-20" })];
        const view = buildOwesMonth(board({ upcoming: { windowDays: 30, truncated: true, items } }));
        expect(view.installments?.coverage).toEqual({ complete: false, throughDate: "2026-12-19" });
    });
});

describe("upcomingIncomplete y splitUpcoming", () => {
    it("el aviso de truncado solo aplica si la ventana elegida pudo quedar incompleta", () => {
        const items = [upcoming({ dueDate: "2026-12-14" })];
        const truncated = { windowDays: 30, truncated: true, items };
        expect(upcomingIncomplete(truncated, "2026-12-12", 7)).toBe(true);
        expect(
            upcomingIncomplete({ ...truncated, items: [upcoming({ dueDate: "2026-12-25" })] }, "2026-12-12", 7),
        ).toBe(false);
        expect(upcomingIncomplete({ ...truncated, truncated: false }, "2026-12-12", 30)).toBe(false);
    });

    it("muestra 6 filas y deja el resto para «Ver N más»", () => {
        const rows = Array.from({ length: 8 }, (_, index) => index);
        expect(splitUpcoming(rows)).toEqual({ shown: [0, 1, 2, 3, 4, 5], rest: [6, 7] });
        expect(splitUpcoming([1, 2, 3])).toEqual({ shown: [1, 2, 3], rest: [] });
    });
});
