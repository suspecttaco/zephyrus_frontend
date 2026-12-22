import { formatMoney } from "@app/shared";
import { BALANCE_TEXTS as T } from "./balances-texts";

describe("BALANCE_TEXTS", () => {
    it("el titular del plan distingue singular y plural", () => {
        expect(T.planHeadline(1)).toBe("1 transferencia salda el grupo");
        expect(T.planHeadline(2)).toBe("2 transferencias saldan el grupo");
    });

    it("los conteos distinguen singular y plural", () => {
        expect(T.expenseCount(1)).toBe("1 gasto");
        expect(T.expenseCount(2)).toBe("2 gastos");
        expect(T.expenseCount(0)).toBe("0 gastos");
        expect(T.movementCount(1)).toBe("1 movimiento");
        expect(T.movementCount(3)).toBe("3 movimientos");
        expect(T.pendingLine(1, "$10.00")).toBe("1 pago pendiente por $10.00");
        expect(T.pendingLine(2, formatMoney(4000))).toBe("2 pagos pendientes por $40.00");
    });

    it("las frases con montos ya formateados", () => {
        expect(T.sumLine(formatMoney(0))).toBe("La suma de los saldos es $0.00");
        expect(T.paidLine(formatMoney(12_000))).toBe("Pagó $120.00");
        expect(T.owedToMe(formatMoney(8000))).toBe("Te deben $80.00");
        expect(T.iOwe(formatMoney(2500))).toBe("Debes $25.00");
        expect(T.markPartial(formatMoney(4000))).toBe("Saldo directo parcial: $40.00");
        expect(T.youMustPay("$25.00", "Ana")).toBe("Debes pagar $25.00 a Ana");
        expect(T.theyMustPay("Ana", "$55.00")).toBe("Ana te debe pagar $55.00");
        expect(T.theyOweYou("Luis", "$15.00")).toBe("Luis te debe $15.00");
        expect(T.youOweThem("Ana", "$40.00")).toBe("Le debes $40.00 a Ana");
    });

    it("la ayuda lleva el nombre del hogar", () => {
        expect(T.help("Familia Gómez")).toBe(
            "Quién tiene saldo a favor o en contra en Familia Gómez y transferencias mínimas para saldar.",
        );
    });

    it("la nota del plan dice que es informativo", () => {
        expect(T.planNote).toBe(
            "Es un plan sugerido para saldar con pocas transferencias. No crea liquidaciones ni mueve dinero.",
        );
    });

    it("las frases del mockup por ancho", () => {
        expect(T.kicker("Familia Gómez")).toBe("Hogar · Familia Gómez");
        expect(T.lineOwedDesktop("Miembro ·6f85")).toBe("Miembro ·6f85 te debe");
        expect(T.lineOwedMobile("·6f85")).toBe("Te debe ·6f85");
        expect(T.lineOweDesktop("Miembro ·30ad")).toBe("Le debes a Miembro ·30ad");
        expect(T.lineOweMobile("Miembro ·30ad")).toBe("A Miembro ·30ad");
        expect(T.linePaidToMe("Miembro ·30ad")).toBe("Miembro ·30ad te pagó");
        expect(T.linePaidToMeMobile("·30ad")).toBe("Te pagó ·30ad");
        expect(T.linePaidByMe("Ana")).toBe("Le pagaste a Ana");
        expect(T.originSplit("$80.00", "$0.00")).toBe("Te deben $80.00 · Debes $0.00");
        expect(T.originCountWithNote("1 movimiento", T.paymentOriginNote)).toBe(
            "1 movimiento · Pagos reúne abonos y liquidaciones que reducen deudas.",
        );
        expect(T.percent(57)).toBe("57%");
        expect(T.categoryProgress("Alimentos", 57)).toBe("Alimentos: 57% del total");
    });
});
