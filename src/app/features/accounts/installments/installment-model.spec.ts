import { advancedPurchase, cancelledPurchase, purchase, settledPurchase } from "./installment-fixtures";
import {
    advanceCost,
    buildCreateBody,
    coveredCount,
    coveredPercent,
    isCycleCharged,
    maxPrepayable,
    monthlyFor,
    previewPrepay,
    reservedDebt,
    statusMeta,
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

describe("isCycleCharged", () => {
    it("verdadero si el próximo cargo es posterior al próximo corte", () => {
        expect(isCycleCharged({ nextChargeDate: "2027-01-15" }, "2026-12-15")).toBe(true);
    });

    it("falso si coinciden, sin corte o sin próximo cargo", () => {
        expect(isCycleCharged({ nextChargeDate: "2026-12-15" }, "2026-12-15")).toBe(false);
        expect(isCycleCharged({ nextChargeDate: "2027-01-15" }, null)).toBe(false);
        expect(isCycleCharged({ nextChargeDate: "2027-01-15" }, undefined)).toBe(false);
        expect(isCycleCharged({ nextChargeDate: null }, "2026-12-15")).toBe(false);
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
