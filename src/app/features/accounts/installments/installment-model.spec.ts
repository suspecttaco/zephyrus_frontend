import { advancedPurchase, cancelledPurchase, purchase, settledPurchase } from "./installment-fixtures";
import {
    advanceCost,
    buildCreateBody,
    canReschedule,
    coveredCount,
    coveredPercent,
    effectivePosting,
    formatPostingDate,
    fromCardState,
    postingDateProblem,
    postingRange,
    purchaseDay,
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

describe("statusMeta y buildCreateBody", () => {
    it("etiqueta, tono e icono por estado", () => {
        expect(statusMeta("ACTIVE")).toEqual({ label: "Activa", tone: "info", icon: "autorenew" });
        expect(statusMeta("SETTLED")).toEqual({ label: "Liquidada", tone: "success", icon: "check_circle" });
        expect(statusMeta("CANCELLED")).toEqual({ label: "Cancelada", tone: "neutral", icon: "cancel" });
    });

    it("«3,000.00» a 6 meses → 300000, 6 y 50000 sin claves extra, con la descripción recortada", () => {
        const body = buildCreateBody(
            {
                accountId: "a1",
                description: "  Refrigerador  ",
                total: "3,000.00",
                installments: 6,
                postedDate: "",
                category: "",
            },
            "2026-12-15",
            true,
        );
        expect(body).toEqual({
            accountId: "a1",
            description: "Refrigerador",
            totalAmountInCents: 300_000,
            totalInstallments: 6,
            monthlyPaymentInCents: 50_000,
        });
        expect(Object.keys(body)).toHaveLength(5);
    });

    it("la categoría elegida viaja y la vacía se omite", () => {
        const value = { accountId: "a1", description: "X", total: "600", installments: 6, postedDate: "" };
        expect(buildCreateBody({ ...value, category: "RENT" }, "2026-12-15", false).category).toBe("RENT");
        expect("category" in buildCreateBody({ ...value, category: "" }, "2026-12-15", false)).toBe(false);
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

describe("fecha de asiento", () => {
    const value = { accountId: "a1", description: "X", total: "600", installments: 6, postedDate: "", category: "" };

    it.each([
        ["", true, undefined],
        ["2026-12-15", true, undefined],
        ["2026-12-10", true, "2026-12-10"],
        ["2026-12-20", true, "2026-12-20"],
        ["2026-12-10", false, undefined],
    ])("con «%s» y corte %s el alta envía postedDate %s", (postedDate, hasCutOff, sent) => {
        const body = buildCreateBody({ ...value, postedDate }, "2026-12-15", hasCutOff);
        expect(body.postedDate).toBe(sent);
        expect("postedDate" in body).toBe(sent !== undefined);
    });

    it("el día de compra es el día civil de startDate en la zona del usuario", () => {
        expect(purchaseDay("2027-01-01T03:00:00.000Z", "America/Mexico_City")).toBe("2026-12-31");
        expect(purchaseDay("2027-01-01T03:00:00.000Z", "Europe/Madrid")).toBe("2027-01-01");
    });

    it("el rango son 30 días antes y después, cruzando mes y año", () => {
        expect(postingRange("2026-12-15")).toEqual({ min: "2026-11-15", max: "2027-01-14" });
        expect(postingRange("2027-01-10")).toEqual({ min: "2026-12-11", max: "2027-02-09" });
    });

    it("distingue fecha inválida y fuera de rango, con los extremos incluidos", () => {
        expect(postingDateProblem("2026-02-30", "2026-03-01")).toBe("invalid");
        expect(postingDateProblem("", "2026-12-15")).toBe("invalid");
        expect(postingDateProblem("2026-11-15", "2026-12-15")).toBeNull();
        expect(postingDateProblem("2027-01-14", "2026-12-15")).toBeNull();
        expect(postingDateProblem("2026-11-14", "2026-12-15")).toBe("range");
        expect(postingDateProblem("2027-01-15", "2026-12-15")).toBe("range");
    });

    it("el asiento efectivo es postedDate o, si es nulo, el día de compra", () => {
        expect(effectivePosting(purchase(), "America/Mexico_City")).toBe("2026-12-06");
        expect(effectivePosting(purchase({ postedDate: "2026-12-09" }), "America/Mexico_City")).toBe("2026-12-09");
        expect(formatPostingDate("2026-12-09")).toBe("9 dic 2026");
    });

    it("son corregibles la activa y la liquidada sin adelantos ni abono", () => {
        expect(canReschedule(purchase())).toBe(true);
        expect(canReschedule(settledPurchase())).toBe(true);
        expect(canReschedule(cancelledPurchase({ advancedInstallments: 0, partialPaidInCents: 0 }))).toBe(false);
        expect(canReschedule(purchase({ advancedInstallments: 1 }))).toBe(false);
        expect(canReschedule(purchase({ partialPaidInCents: 1 }))).toBe(false);
    });
});
