import {
    card,
    concepts,
    emptySummary,
    fullSummary,
    household,
    ORO,
    person,
    upcoming,
    VISA,
} from "./dashboard-fixtures";
import type { DashboardSummary, DashboardUpcomingItem } from "./dashboard-model";
import {
    buildOwesMonth,
    installmentCoverage,
    monthEndIso,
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
    const base = emptySummary();
    return emptySummary({
        owes: {
            ...base.owes,
            month: { month: "2026-12", cardsInCents: 330_000, householdsInCents: 90_000, totalInCents: 420_000 },
            cards: [
                card({
                    accountId: VISA,
                    name: "Visa Oro",
                    cutOffDay: 18,
                    paymentDueDays: 10,
                    currentPaymentDueDate: "2026-12-28",
                    daysUntilPaymentDue: 16,
                    nextCutOffDate: "2027-01-18",
                    nextPaymentDueDate: "2027-01-28",
                    dueThisMonthInCents: 250_000,
                }),
                card({
                    accountId: ORO,
                    name: "Sin fecha",
                    cutOffDay: null,
                    paymentDueDays: null,
                    currentPaymentDueDate: null,
                    daysUntilPaymentDue: null,
                    nextCutOffDate: null,
                    nextPaymentDueDate: null,
                    dueThisMonthInCents: 80_000,
                }),
                card({
                    accountId: "otra",
                    name: "Fuera del mes",
                    usedCreditInCents: 40_000,
                    dueThisMonthInCents: 0,
                }),
                card({ accountId: "en-cero", name: "En cero", usedCreditInCents: 0, dueThisMonthInCents: 0 }),
            ],
            households: [
                household({ groupId: "g1", name: "Casa Roma", iOweInCents: 60_000 }),
                household({ groupId: "g2", name: "Depa", iOweInCents: 30_000 }),
            ],
            householdsTruncated: true,
            persons: [person()],
        },
        ...patch,
    });
}

describe("buildOwesMonth: tarjetas", () => {
    it("lista solo las tarjetas con monto en el mes, en el orden recibido, y las filas suman el subtotal", () => {
        const view = buildOwesMonth(board());
        expect(view.cards.map((row) => [row.name, row.amountInCents])).toEqual([
            ["Visa Oro", 250_000],
            ["Sin fecha", 80_000],
        ]);
        expect(view.cards.reduce((sum, row) => sum + row.amountInCents, 0)).toBe(view.cardsInCents);
    });

    it("la fecha y el rótulo salen del estado al que pertenece el pago (current ?? next)", () => {
        const [visa, sinFecha] = buildOwesMonth(board()).cards;
        expect(visa).toMatchObject({ state: "closed", days: 16 });
        expect(visa.dates.pending).toEqual({ statementCutOff: "2026-12-18", dueDate: "2026-12-28", days: 16 });
        expect(sinFecha).toMatchObject({ state: "none", days: null });
    });

    it("una tarjeta sin pago pendiente usa el ciclo abierto", () => {
        const summary = board();
        summary.owes.cards[0] = {
            ...summary.owes.cards[0],
            currentPaymentDueDate: null,
            daysUntilPaymentDue: null,
        };
        const [row] = buildOwesMonth(summary).cards;
        expect(row.state).toBe("open");
        expect(row.dates.open).toMatchObject({ cutOff: "2027-01-18", dueDate: "2027-01-28" });
        expect(row.days).toBe(47);
    });

    it("cuenta aparte las tarjetas con deuda y pago fuera del mes, sin las que están en cero", () => {
        expect(buildOwesMonth(board()).outsideMonthCards).toBe(1);
    });
});

describe("buildOwesMonth: hogares y personas", () => {
    it("cada hogar es una fila con su importe y las filas suman el subtotal", () => {
        const view = buildOwesMonth(board());
        expect(view.households.map((row) => [row.name, row.amountInCents])).toEqual([
            ["Casa Roma", 60_000],
            ["Depa", 30_000],
        ]);
        expect(view.households.reduce((sum, row) => sum + row.amountInCents, 0)).toBe(view.householdsInCents);
        expect(view.householdsTruncated).toBe(true);
        expect(view.persons).toHaveLength(1);
    });

    it("los conceptos del hogar se calculan desde lo que debes, sin importes en cero", () => {
        const view = buildOwesMonth(
            board({
                owes: {
                    ...board().owes,
                    households: [
                        household({
                            byConcept: concepts({
                                LOAN: { iOweInCents: 10_000, lineCount: 1 },
                                HOUSEHOLD_EXPENSE: { iOweInCents: 50_000, lineCount: 4 },
                                SETTLEMENT: { owedToMeInCents: 5_000, lineCount: 1 },
                            }),
                        }),
                    ],
                },
            }),
        );
        expect(view.households[0].byConcept.map((concept) => [concept.concept, concept.cents])).toEqual([
            ["HOUSEHOLD_EXPENSE", 50_000],
            ["LOAN", 10_000],
        ]);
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
        expect(view.installments?.byCard.map((group) => [group.accountName, group.subtotalInCents])).toEqual([
            ["Visa Clásica", 20_000],
            ["Oro", 25_000],
        ]);
        const lines = view.installments?.byCard.flatMap((group) => group.lines) ?? [];
        expect(lines.reduce((sum, line) => sum + line.amountInCents, 0)).toBe(45_000);
        expect(lines[0]).toMatchObject({ overdue: true, number: 2, total: 12 });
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
