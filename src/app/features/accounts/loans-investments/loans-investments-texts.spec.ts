import { translateValidationMessage } from "@app/core/api";
import { formatMoney } from "@app/shared";
import { LI_MESSAGES, LI_TEXTS } from "./loans-investments-texts";

describe("LI_TEXTS", () => {
    it("pluraliza préstamos, abonos, inversiones, aportes y rendimientos", () => {
        expect(LI_TEXTS.loans.total(1)).toBe("1 préstamo");
        expect(LI_TEXTS.loans.total(3)).toBe("3 préstamos");
        expect(LI_TEXTS.loanDetail.paymentsTotal(1)).toBe("1 abono");
        expect(LI_TEXTS.loanDetail.paymentsTotal(0)).toBe("0 abonos");
        expect(LI_TEXTS.investments.total(2)).toBe("2 inversiones");
        expect(LI_TEXTS.investmentDetail.contributionsTotal(1)).toBe("1 aporte");
        expect(LI_TEXTS.investmentDetail.returnsTotal(4)).toBe("4 rendimientos");
    });

    it("usa montos ya formateados por formatMoney", () => {
        expect(LI_TEXTS.loans.paidOf(formatMoney(100_000), formatMoney(300_000))).toBe("Pagado $1,000.00 de $3,000.00");
        expect(LI_TEXTS.loans.initial(formatMoney(300_000))).toBe("Monto inicial $3,000.00");
        expect(LI_TEXTS.loanDetail.payOver(formatMoney(2500))).toBe(
            "El abono no puede superar el saldo pendiente ($25.00).",
        );
        expect(LI_TEXTS.loanDetail.afterPayment(formatMoney(0))).toBe("Saldo tras el abono: $0.00");
        expect(LI_TEXTS.investmentDetail.returnPanel.lossMessage("$200.00")).toBe(
            "¿Registrar una pérdida de $200.00? No se puede deshacer.",
        );
        expect(LI_TEXTS.investmentDetail.contribute.expense("$10.00", "Nómina")).toBe(
            "Se registrará un egreso de $10.00 en Nómina.",
        );
    });

    it("redacta los avisos fijos, las explicaciones de ausencia y el resultado desconocido", () => {
        expect(LI_TEXTS.loanForm.notice).toContain("no mueve dinero de tus cuentas");
        expect(LI_TEXTS.loanDetail.moneyNotice).toContain("el balance quedaría invertido");
        expect(LI_TEXTS.loanDetail.hints["lender-cannot-pay"]).toBe(
            "Abona quien recibió el préstamo; tú puedes liquidarlo cuando te haya pagado.",
        );
        expect(LI_TEXTS.loanDetail.hints["borrower-cannot-liquidate"]).toBe(
            "Libera el préstamo quien lo otorgó: tú puedes registrar abonos.",
        );
        expect(LI_TEXTS.loanDetail.liquidateMessage("Seguro", "$20.00")).toBe(
            "¿Liquidar «Seguro»? Se registrará un abono por el saldo pendiente ($20.00) y el préstamo quedará pagado. Esto lo marca como pagado en Balances; no mueve dinero de tus cuentas.",
        );
        expect(LI_TEXTS.unknown.message(LI_TEXTS.unknown.payments)).toBe(
            "No pudimos confirmar si se registró. Revisa los abonos antes de volver a intentarlo: repetirlo podría registrarlo dos veces.",
        );
        expect(LI_TEXTS.loans.emptyFiltered("pagados")).toBe("No hay préstamos pagados con estos filtros");
        expect(LI_TEXTS.loans.emptyFiltered("todos")).toBe("No hay préstamos con estos filtros");
        expect(LI_TEXTS.investments.expected("10.5")).toBe("Rendimiento esperado 10.5 % anual");
        expect(LI_TEXTS.investmentDetail.share(60)).toBe("60 %");
    });

    it("recorta la descripción larga del diálogo de liquidar", () => {
        expect(LI_TEXTS.loanDetail.liquidateMessage("a".repeat(200), "$1.00")).toContain(`«${"a".repeat(80)}…»`);
    });

    it("traduce los 400 por campo sin dejar texto del backend", () => {
        expect(translateValidationMessage("amountInCents", "Must be at least 1 value.", LI_MESSAGES)).toBe(
            "Escribe un monto válido, mayor a $0.00.",
        );
        expect(translateValidationMessage("description", "Must be at most 1000 characters.", LI_MESSAGES)).toBe(
            "La descripción puede tener hasta 1,000 caracteres.",
        );
        expect(translateValidationMessage("name", "Must be at most 120 characters.", LI_MESSAGES)).toBe(
            "El nombre puede tener hasta 120 caracteres.",
        );
        expect(translateValidationMessage("expectedReturn", "The value is invalid.", LI_MESSAGES)).toContain(
            "0 y 1,000",
        );
    });
});
