import {
    afterMonthOf,
    creditPercentOf,
    creditRingSegments,
    creditSupport,
    flowPercent,
    flowRingSegments,
    spentBar,
    typeBalance,
} from "./hero-model";

const month = (incomeInCents: number, expenseInCents: number) => ({ incomeInCents, expenseInCents });

describe("flowPercent y spentBar", () => {
    it("redondea egresos sobre ingresos", () => {
        expect(flowPercent(month(4_880_000, 1_790_000))).toBe(37);
        expect(spentBar(month(4_880_000, 1_790_000))).toEqual({ spentPercent: 37, over: false });
    });

    it("sin ingresos no hay porcentaje: con egresos la barra se llena y sin ellos queda vacía", () => {
        expect(flowPercent(month(0, 500))).toBeNull();
        expect(spentBar(month(0, 500))).toEqual({ spentPercent: 100, over: true });
        expect(spentBar(month(0, 0))).toEqual({ spentPercent: 0, over: false });
    });

    it("con egresos mayores a los ingresos la barra se topa en 100 y marca el exceso", () => {
        expect(flowPercent(month(1_000, 1_500))).toBe(150);
        expect(spentBar(month(1_000, 1_500))).toEqual({ spentPercent: 100, over: true });
    });
});

describe("anillos", () => {
    it.each([
        [month(10_000, 3_000), "success", 30],
        [month(10_000, 8_000), "warning", 80],
        [month(10_000, 12_000), "error", 100],
        [month(0, 100), "error", 100],
    ])("gasto del mes %j -> tono %s, llenado %i", (data, tone, value) => {
        expect(flowRingSegments(data)).toEqual([{ tone, value }]);
    });

    it.each([
        [25, "primary", 25],
        [70, "warning", 70],
        [95, "error", 95],
        [140, "error", 100],
        [null, "primary", 0],
    ])("uso del crédito %s %% -> tono %s, llenado %i", (percent, tone, value) => {
        expect(creditRingSegments({ creditUtilizationPercent: percent })).toEqual([{ tone, value }]);
    });
});

describe("creditSupport, afterMonthOf y typeBalance", () => {
    it("sin tarjetas (límite 0) no hay línea de apoyo", () => {
        expect(
            creditSupport({ creditUsedInCents: 0, creditLimitInCents: 0, creditUtilizationPercent: null }),
        ).toBeNull();
    });

    it("con tarjetas entrega usado, límite y porcentaje redondeado", () => {
        expect(
            creditSupport({ creditUsedInCents: 254_500, creditLimitInCents: 700_000, creditUtilizationPercent: 36.4 }),
        ).toEqual({ usedInCents: 254_500, limitInCents: 700_000, percent: 36 });
        expect(creditPercentOf({ creditUtilizationPercent: null })).toBeNull();
    });

    it("tras pagar el mes resta lo que vence y puede quedar negativo", () => {
        expect(afterMonthOf(3_335_000, 0)).toBe(3_335_000);
        expect(afterMonthOf(100_000, 250_000)).toBe(-150_000);
    });

    it("el saldo por tipo suma 0 cuando el tipo no existe", () => {
        const accounts = { byType: [{ type: "DEBIT" as const, count: 1, balanceInCents: 500 }] };
        expect(typeBalance(accounts, "DEBIT")).toBe(500);
        expect(typeBalance(accounts, "CASH")).toBe(0);
    });
});
