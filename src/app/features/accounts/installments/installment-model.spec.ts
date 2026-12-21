import { todayCivil } from "@app/shared";
import { advancedPurchase, cancelledPurchase, purchase, settledPurchase } from "./installment-fixtures";
import {
    advanceCost,
    buildCreateBody,
    coveredCount,
    coveredPercent,
    cycleChargeConflict,
    fromCardState,
    type CycleConflict,
    maxPrepayable,
    monthlyFor,
    previewPrepay,
    reservedDebt,
    statusMeta,
    STATUS_PILL_CLASSES,
} from "./installment-model";

describe("monthlyFor", () => {
    it.each([
        [300_000, 6, 50_000],
        [100_000, 3, 33_334],
        [1, 3, 1],
        [99_999_999, 6, 16_666_667],
        [300_000, 120, 2_500],
    ])("%d a %d meses → %d", (total, count, expected) => {
        expect(monthlyFor(total, count)).toBe(expected);
    });

    it.each([
        [0, 6],
        [300_000, 0],
        [300_000, 121],
        [300_000, 1.5],
        [300.5, 6],
        [Number.MAX_SAFE_INTEGER, 3],
    ])("%d a %d meses no es válido", (total, count) => {
        expect(monthlyFor(total, count)).toBeNull();
    });
});

describe("reservedDebt y contadores", () => {
    it("la deuda reservada es mensualidad por meses (100000 a 3 meses → 100002)", () => {
        expect(reservedDebt(33_334, 3)).toBe(100_002);
    });

    it("coveredCount suma cargadas y adelantadas", () => {
        expect(coveredCount(advancedPurchase())).toBe(4);
        expect(coveredCount(purchase())).toBe(0);
    });
});

describe("coveredPercent", () => {
    it.each([
        ["sin cubrir", purchase({ remainingDebtInCents: 300_000 }), 0],
        ["una pagada", purchase({ remainingDebtInCents: 250_000 }), 17],
        ["la compra del 6 dic (1 pagada, 3 adelantadas, abono 10000)", advancedPurchase(), 70],
        ["sin restante", purchase({ remainingDebtInCents: 0 }), 100],
        ["liquidada", settledPurchase(), 100],
        [
            "reserva de 100002 sin tocar",
            purchase({ monthlyPaymentInCents: 33_334, totalInstallments: 3, remainingDebtInCents: 100_002 }),
            0,
        ],
        ["cancelada conserva lo cubierto", cancelledPurchase(), 70],
    ])("%s → %d %%", (_name, value, expected) => {
        expect(coveredPercent(value)).toBe(expected);
    });

    it("acota a 0 y 100", () => {
        expect(coveredPercent(purchase({ remainingDebtInCents: 999_999 }))).toBe(0);
        expect(coveredPercent(purchase({ remainingDebtInCents: -5 }))).toBe(100);
        expect(coveredPercent(purchase({ monthlyPaymentInCents: 0 }))).toBe(0);
    });
});

describe("adelantos", () => {
    it("maxPrepayable: 10 meses de 30000 sin abono → 270000", () => {
        expect(maxPrepayable(purchase({ monthlyPaymentInCents: 30_000, remainingInstallments: 10 }))).toBe(270_000);
    });

    it("maxPrepayable: con una restante, inactiva o con abono", () => {
        expect(maxPrepayable(purchase({ remainingInstallments: 1 }))).toBe(0);
        expect(maxPrepayable(purchase({ remainingInstallments: 5, active: false }))).toBe(0);
        expect(maxPrepayable(purchase({ remainingInstallments: 2, partialPaidInCents: 10_000 }))).toBe(40_000);
    });

    it("advanceCost: 2 × 50000 → 100000 y con abono 10000 → 90000", () => {
        expect(advanceCost(purchase(), 2)).toBe(100_000);
        expect(advanceCost(purchase({ partialPaidInCents: 10_000 }), 2)).toBe(90_000);
    });

    it("previewPrepay: el ejemplo de la API (300000 a 10 meses, 260000 → 8 y abono 20000)", () => {
        const example = purchase({ monthlyPaymentInCents: 30_000, remainingInstallments: 10 });
        expect(previewPrepay(example, 260_000)).toEqual({ installments: 8, partialInCents: 20_000 });
    });

    it("previewPrepay suma el abono previo: 60000 con abono 10000 sobre 50000 → 1 y 20000", () => {
        expect(previewPrepay(purchase({ partialPaidInCents: 10_000 }), 60_000)).toEqual({
            installments: 1,
            partialInCents: 20_000,
        });
    });
});

describe("cycleChargeConflict", () => {
    type Row = [
        row: string,
        cutOffDay: number | null | undefined,
        today: string,
        paid: number,
        nextCharge: string | null,
        expected: CycleConflict | null,
    ];
    // Cada fila espeja la tabla de casos de N80 (design.md del backend) para que la regla no diverja en silencio.
    const rows: Row[] = [
        ["1 corte hoy, primer cargo el mes siguiente", 18, "2026-12-18", 0, "2027-01-18", null],
        ["2 corte hoy con una mensualidad pagada", 18, "2026-12-18", 1, "2027-02-18", "CHARGED_FOR_CLOSING_CYCLE"],
        ["3 un día después del corte", 18, "2026-12-19", 1, "2027-02-18", "CYCLE_CHARGED"],
        ["4 un mes después, sigue la ventana", 18, "2027-01-18", 0, "2027-01-18", null],
        ["5 fin de año con la compra del corte", 18, "2026-12-31", 0, "2027-01-18", null],
        ["6 primer cargo hoy (CLOSING)", 18, "2026-12-18", 0, "2026-12-18", null],
        [
            "7 corte hoy, pagada y cargo en el corte siguiente",
            18,
            "2026-12-18",
            1,
            "2027-01-18",
            "CHARGED_FOR_CLOSING_CYCLE",
        ],
        ["8 un día después de pagar en corte", 18, "2026-12-19", 1, "2027-01-18", null],
        ["9 corte posterior a hoy", 13, "2026-12-18", 0, "2027-01-13", null],
        ["10 corte 31 en enero", 31, "2027-01-31", 0, "2027-02-28", null],
        ["11 corte 31 ajustado a febrero", 31, "2027-02-28", 0, "2027-03-31", null],
        ["12 corte 31 en febrero bisiesto", 31, "2028-02-29", 0, "2028-03-31", null],
        ["13 corte 30 ajustado a febrero", 30, "2027-02-28", 0, "2027-03-30", null],
        ["14 cambio de año", 31, "2026-12-31", 0, "2027-01-31", null],
        ["15 cargo más allá del corte siguiente", 18, "2026-12-18", 0, "2027-02-18", "CHARGED_FOR_CLOSING_CYCLE"],
        ["16 corte cambiado de 18 a 25", 25, "2026-12-18", 0, "2027-01-18", "CYCLE_CHARGED"],
        ["17 corte cambiado y hoy es el nuevo corte", 25, "2026-12-25", 0, "2027-01-18", null],
        ["18 sin próximo cargo", 18, "2026-12-18", 0, null, null],
        ["19 sin día de corte", null, "2026-12-18", 0, "2027-01-18", null],
        ["20 una mensualidad pagada, corte posterior", 10, "2026-12-18", 1, "2027-02-10", "CYCLE_CHARGED"],
        ["21 sin pagar, corte posterior", 10, "2026-12-18", 0, "2027-01-10", null],
        ["22 dos mensualidades en el mismo corte", 18, "2027-01-18", 1, "2027-02-18", "CHARGED_FOR_CLOSING_CYCLE"],
        ["23 última mensualidad de la ventana", 18, "2027-01-19", 1, "2027-02-18", null],
    ];

    it.each(rows)("%s", (_row, cutOffDay, today, paid, nextCharge, expected) => {
        expect(cycleChargeConflict({ paidInstallments: paid, nextChargeDate: nextCharge }, { cutOffDay, today })).toBe(
            expected,
        );
    });

    it("24 el adelanto no entra en la regla", () => {
        const base = purchase({ paidInstallments: 0, nextChargeDate: "2027-01-18" });
        const context = { cutOffDay: 18, today: "2026-12-18" };
        expect(cycleChargeConflict(base, context)).toBeNull();
        const advanced = { ...base, advancedInstallments: 2 };
        expect(cycleChargeConflict(advanced, context)).toBeNull();
        const paidOnce = { ...base, paidInstallments: 1, advancedInstallments: 0 };
        expect(cycleChargeConflict(paidOnce, context)).toBe("CHARGED_FOR_CLOSING_CYCLE");
    });

    it.each([undefined, null, 0])("sin día de corte (%s) decide el servidor", (cutOffDay) => {
        expect(
            cycleChargeConflict(
                { paidInstallments: 1, nextChargeDate: "2027-02-18" },
                { cutOffDay, today: "2026-12-18" },
            ),
        ).toBeNull();
    });

    type Clock = [
        row: string,
        instant: string,
        zone: string,
        paid: number,
        nextCharge: string,
        expected: CycleConflict | null,
    ];
    const clocks: Clock[] = [
        [
            "25 Mexico_City 23:59 del 17",
            "2026-12-18T05:59:00Z",
            "America/Mexico_City",
            0,
            "2027-01-18",
            "CYCLE_CHARGED",
        ],
        ["26 Mexico_City 00:00 del 18", "2026-12-18T06:00:00Z", "America/Mexico_City", 0, "2027-01-18", null],
        ["27 Mazatlan 23:59 del 17", "2026-12-18T06:59:00Z", "America/Mazatlan", 0, "2027-01-18", "CYCLE_CHARGED"],
        ["28 Mazatlan 00:00 del 18", "2026-12-18T07:00:00Z", "America/Mazatlan", 0, "2027-01-18", null],
        ["29a 06:30Z en Mexico_City", "2026-12-18T06:30:00Z", "America/Mexico_City", 0, "2027-01-18", null],
        ["29b 06:30Z en Mazatlan", "2026-12-18T06:30:00Z", "America/Mazatlan", 0, "2027-01-18", "CYCLE_CHARGED"],
        [
            "30 tras pagar a las 00:00",
            "2026-12-18T06:00:00Z",
            "America/Mexico_City",
            1,
            "2027-02-18",
            "CHARGED_FOR_CLOSING_CYCLE",
        ],
        ["31a último día de la ventana", "2027-01-19T05:59:00Z", "America/Mexico_City", 0, "2027-01-18", null],
        ["31b día siguiente a la ventana", "2027-01-19T06:00:00Z", "America/Mexico_City", 0, "2027-01-18", null],
    ];

    it.each(clocks)("%s", (_row, instant, zone, paid, nextCharge, expected) => {
        const today = todayCivil(new Date(instant), zone);
        expect(
            cycleChargeConflict({ paidInstallments: paid, nextChargeDate: nextCharge }, { cutOffDay: 18, today }),
        ).toBe(expected);
    });
});

describe("statusMeta y buildCreateBody", () => {
    it("etiqueta, tono e icono por estado", () => {
        expect(statusMeta("ACTIVE")).toEqual({ label: "Activa", tone: "info", icon: "autorenew" });
        expect(statusMeta("SETTLED")).toEqual({ label: "Liquidada", tone: "success", icon: "check_circle" });
        expect(statusMeta("CANCELLED")).toEqual({ label: "Cancelada", tone: "neutral", icon: "cancel" });
    });

    it("«3,000.00» a 6 meses → 300000, 6 y 50000 sin claves extra, con la descripción recortada", () => {
        const body = buildCreateBody({
            accountId: "a1",
            description: "  Refrigerador  ",
            total: "3,000.00",
            installments: 6,
        });
        expect(body).toEqual({
            accountId: "a1",
            description: "Refrigerador",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
            monthlyPaymentInCents: 50_000,
        });
        expect(Object.keys(body)).toHaveLength(5);
    });
});

describe("origen desde la tarjeta y colores de estado", () => {
    it("el estado de navegación lleva la tarjeta de origen", () => {
        expect(fromCardState("a3")).toEqual({ origen: "tarjeta", cuenta: "a3" });
    });

    it("cada estado de la compra tiene su color y coincide con los que ya traen etiqueta", () => {
        expect(Object.keys(STATUS_PILL_CLASSES).sort()).toEqual(["ACTIVE", "CANCELLED", "SETTLED"]);
        expect(STATUS_PILL_CLASSES.ACTIVE).toBe("bg-primary/10 text-primary");
        expect(STATUS_PILL_CLASSES.SETTLED).toContain("bg-success-container");
        expect(statusMeta("ACTIVE").label).toBe("Activa");
    });
});
