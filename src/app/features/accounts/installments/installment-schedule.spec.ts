import { advancedPurchase, cancelledPurchase, purchase, settledPurchase } from "./installment-fixtures";
import type { InstallmentPurchase } from "./installment-model";
import {
    buildCalendar,
    calendarWindow,
    nextChargeAfter,
    nextOpeningAfter,
    type CalendarRow,
} from "./installment-schedule";

const pendingSum = (rows: CalendarRow[]) =>
    rows
        .filter((row) => row.state === "next" || row.state === "pending")
        .reduce((sum, row) => sum + row.amountInCents, 0);

const view = (rows: CalendarRow[]) => rows.map((row) => [row.state, row.date, row.amountInCents]);

describe("nextChargeAfter", () => {
    it.each([
        [15, "2026-12-15", "2027-01-15"],
        [15, "2027-01-15", "2027-02-15"],
        [31, "2026-01-31", "2026-02-28"],
        [31, "2026-02-28", "2026-03-31"],
        [31, "2028-01-31", "2028-02-29"],
        [30, "2026-01-30", "2026-02-28"],
        [30, "2026-02-28", "2026-03-30"],
        [29, "2026-01-29", "2026-02-28"],
        [29, "2028-01-29", "2028-02-29"],
        [6, "2027-01-06", "2027-02-06"],
        [15, "2026-12-01", "2026-12-15"],
    ])("corte %d desde %s → %s", (day, previous, expected) => {
        expect(nextChargeAfter(day, previous)).toBe(expected);
    });
});

describe("nextOpeningAfter", () => {
    const chain = (day: number, cycle: "NEXT" | "CLOSING", first: string) => {
        const second = nextOpeningAfter(day, cycle, first);
        return [first, second, nextOpeningAfter(day, cycle, second)];
    };

    it.each([
        ["NEXT", 18, ["2027-01-18", "2027-02-18", "2027-03-18"]],
        ["CLOSING", 18, ["2027-01-19", "2027-02-19", "2027-03-19"]],
        ["CLOSING", 31, ["2027-02-01", "2027-03-01", "2027-04-01"]],
        ["NEXT", 31, ["2027-01-31", "2027-02-28", "2027-03-31"]],
        ["NEXT", 29, ["2027-01-29", "2027-02-28", "2027-03-29"]],
        ["NEXT", 30, ["2028-01-30", "2028-02-29", "2028-03-30"]],
        ["CLOSING", 29, ["2028-01-30", "2028-03-01", "2028-03-30"]],
        ["CLOSING", 30, ["2026-12-31", "2027-01-31", "2027-03-01"]],
    ] as const)("%s con corte %i encadena las aperturas", (cycle, day, dates) => {
        expect(chain(day, cycle, dates[0])).toEqual([...dates]);
    });
});

describe("buildCalendar", () => {
    it("con CLOSING las siguientes fechas son el día posterior a cada corte", () => {
        const three = purchase({ totalInstallments: 3, remainingInstallments: 3, nextChargeDate: "2027-01-19" });
        expect(buildCalendar(three, 18, "CLOSING").map((row) => row.date)).toEqual([
            "2027-01-19",
            "2027-02-19",
            "2027-03-19",
        ]);
    });

    it("sin día de corte la tarjeta no aplica el ciclo CLOSING", () => {
        const two = purchase({ totalInstallments: 2, remainingInstallments: 2, nextChargeDate: "2027-01-19" });
        expect(buildCalendar(two, null, "CLOSING").map((row) => row.date)).toEqual(["2027-01-19", "2027-02-19"]);
    });

    it("la compra del 6 dic: cargada, próxima, por cargar con abono y tres adelantadas", () => {
        const rows = buildCalendar(advancedPurchase(), 15);
        expect(view(rows)).toEqual([
            ["charged", null, 50_000],
            ["next", "2027-01-15", 50_000],
            ["pending", "2027-02-15", 40_000],
            ["advanced", null, 50_000],
            ["advanced", null, 50_000],
            ["advanced", null, 50_000],
        ]);
        expect(rows[2]?.partialInCents).toBe(10_000);
        expect(pendingSum(rows)).toBe(90_000);
    });

    it("compra recién creada de 6 con corte 15 desde 2026-12-15", () => {
        const rows = buildCalendar(purchase(), 15);
        expect(rows.map((row) => row.date)).toEqual([
            "2026-12-15",
            "2027-01-15",
            "2027-02-15",
            "2027-03-15",
            "2027-04-15",
            "2027-05-15",
        ]);
        expect(rows[0]?.state).toBe("next");
        expect(rows.slice(1).every((row) => row.state === "pending")).toBe(true);
        expect(pendingSum(rows)).toBe(300_000);
    });

    it("corte 31 desde 2026-01-31 ajusta al largo del mes y 2028 es bisiesto", () => {
        const three = purchase({ totalInstallments: 3, remainingInstallments: 3, nextChargeDate: "2026-01-31" });
        expect(buildCalendar(three, 31).map((row) => row.date)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
        const leap = purchase({ totalInstallments: 2, remainingInstallments: 2, nextChargeDate: "2028-01-31" });
        expect(buildCalendar(leap, 31).map((row) => row.date)).toEqual(["2028-01-31", "2028-02-29"]);
    });

    it("corte 30 desde 2026-01-30 → 02-28 y 03-30", () => {
        const three = purchase({ totalInstallments: 3, remainingInstallments: 3, nextChargeDate: "2026-01-30" });
        expect(buildCalendar(three, 30).map((row) => row.date)).toEqual(["2026-01-30", "2026-02-28", "2026-03-30"]);
    });

    it("cambia de año: 2026-12-15 → 2027-01-15", () => {
        const two = purchase({ totalInstallments: 2, remainingInstallments: 2 });
        expect(buildCalendar(two, 15).map((row) => row.date)).toEqual(["2026-12-15", "2027-01-15"]);
    });

    it("sin día de corte usa el día de nextChargeDate", () => {
        const noCutOff = purchase({ nextChargeDate: "2027-01-06" });
        expect(buildCalendar(noCutOff, null).map((row) => row.date)).toEqual([
            "2027-01-06",
            "2027-02-06",
            "2027-03-06",
            "2027-04-06",
            "2027-05-06",
            "2027-06-06",
        ]);
    });

    it("con una restante y abono, la última fila es mensualidad − abono y coincide con nextChargeAmountInCents", () => {
        const last = purchase({
            paidInstallments: 5,
            remainingInstallments: 1,
            partialPaidInCents: 10_000,
            nextChargeAmountInCents: 40_000,
            remainingDebtInCents: 40_000,
            nextChargeDate: "2027-05-15",
        });
        const rows = buildCalendar(last, 15);
        expect(rows.at(-1)).toMatchObject({ state: "next", amountInCents: 40_000, partialInCents: 10_000 });
        expect(pendingSum(rows)).toBe(40_000);
    });

    it("cancelada: las no cargadas ni adelantadas quedan «cancelled» y sin fecha", () => {
        const rows = buildCalendar(cancelledPurchase(), 15);
        expect(rows.map((row) => row.state)).toEqual([
            "charged",
            "cancelled",
            "cancelled",
            "advanced",
            "advanced",
            "advanced",
        ]);
        expect(rows.every((row) => row.date === null)).toBe(true);
    });

    it("liquidada: todas «charged» o «advanced»", () => {
        const rows = buildCalendar(settledPurchase({ paidInstallments: 3, advancedInstallments: 3 }), 15);
        expect(rows.map((row) => row.state)).toEqual([
            "charged",
            "charged",
            "charged",
            "advanced",
            "advanced",
            "advanced",
        ]);
    });

    it("activa con nextChargeDate nulo: las por cargar no llevan fecha", () => {
        const rows = buildCalendar(purchase({ nextChargeDate: null }), 15);
        expect(rows.every((row) => row.date === null)).toBe(true);
        expect(rows[0]?.state).toBe("next");
    });

    it("120 mensualidades: 120 filas y la suma por cargar es la deuda restante", () => {
        const many: InstallmentPurchase = purchase({
            totalAmountInCents: 300_000,
            totalInstallments: 120,
            monthlyPaymentInCents: 2_500,
            remainingInstallments: 120,
            remainingDebtInCents: 300_000,
            nextChargeAmountInCents: 2_500,
        });
        const rows = buildCalendar(many, 15);
        expect(rows).toHaveLength(120);
        expect(pendingSum(rows)).toBe(300_000);
        expect(rows.at(-1)?.date).toBe("2036-11-15");
    });
});

describe("calendarWindow", () => {
    const rows = (total: number, charged: number): CalendarRow[] =>
        Array.from({ length: total }, (_, index) => ({
            number: index + 1,
            state: index < charged ? "charged" : "pending",
            date: null,
            amountInCents: 1,
            partialInCents: 0,
        }));

    it("12 o menos filas se muestran todas", () => {
        expect(calendarWindow(rows(12, 3), false)).toMatchObject({ hidden: 0 });
        expect(calendarWindow(rows(12, 3), false).rows).toHaveLength(12);
    });

    it("24 con 5 cargadas: 12 filas desde la quinta y 12 ocultas", () => {
        const window = calendarWindow(rows(24, 5), false);
        expect(window.rows).toHaveLength(12);
        expect(window.rows[0]?.number).toBe(5);
        expect(window.hidden).toBe(12);
    });

    it("expandido muestra las 24", () => {
        expect(calendarWindow(rows(24, 5), true)).toMatchObject({ hidden: 0 });
        expect(calendarWindow(rows(24, 5), true).rows).toHaveLength(24);
    });

    it("sin cargadas empieza en la primera y con casi todas cargadas no se sale del final", () => {
        expect(calendarWindow(rows(24, 0), false).rows[0]?.number).toBe(1);
        expect(calendarWindow(rows(24, 23), false).rows[0]?.number).toBe(13);
    });
});

describe("buildCalendar con asiento futuro", () => {
    const pending = purchase({ totalInstallments: 3, nextChargeDate: "2026-12-20" });

    it.each([
        ["NEXT" as const, ["2026-12-20", "2027-01-15", "2027-02-15"]],
        ["CLOSING" as const, ["2026-12-20", "2027-01-16", "2027-02-16"]],
    ])("con %s la primera es el asiento y las demás cada apertura", (cycle, dates) => {
        const rows = buildCalendar(pending, 15, cycle);
        expect(rows.map((row) => row.date)).toEqual(dates);
        expect(rows.map((row) => row.state)).toEqual(["next", "pending", "pending"]);
    });
});
