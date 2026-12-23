import { translateValidationMessage, type ValidationMessageSet } from "@app/core/api";
import { setFormat } from "@app/shared";
import { ACCOUNT_TEXTS } from "./accounts/accounts-texts";
import { CUTOFF_MESSAGES, CUTOFF_TEXTS } from "./accounts/cutoffs/cutoffs-texts";
import { INSTALLMENT_MESSAGES, INSTALLMENT_TEXTS } from "./accounts/installments/installments-texts";
import { LI_MESSAGES, LI_TEXTS } from "./accounts/loans-investments/loans-investments-texts";
import { MOVEMENT_MESSAGES, MOVEMENT_TEXTS } from "./accounts/movements/movements-texts";
import { RECURRING_MESSAGES, RECURRING_TEXTS } from "./accounts/recurring/recurring-texts";
import { EXPENSE_TEXTS, REJECTION_TEXTS } from "./group-expenses/expenses-texts";
import { REPORTS_MESSAGES, REPORTS_TEXTS } from "./reports/reports-texts";
import { SHOPPING_MESSAGES, SHOPPING_TEXTS } from "./shopping-lists/shopping-texts";

function fieldText(set: ValidationMessageSet, field: string, message: string): string {
    return translateValidationMessage(field, message, set);
}

describe("textos con ejemplo de monto: se evalúan al mostrarse, no al cargar el módulo", () => {
    it("movimientos", () => {
        expect(MOVEMENT_TEXTS.amountRequired).toBe("Escribe un monto mayor que cero, por ejemplo 1,250.50.");
        expect(fieldText(MOVEMENT_MESSAGES, "amountInCents", "Required.")).toContain("1,250.50");
        setFormat({ locale: "es-ES", currency: "EUR" });
        expect(MOVEMENT_TEXTS.amountRequired).toBe("Escribe un monto mayor que cero, por ejemplo 1.250,50.");
        expect(fieldText(MOVEMENT_MESSAGES, "amountInCents", "Required.")).toContain("1.250,50");
        expect(MOVEMENT_MESSAGES.fieldFallbacks?.["amountInCents"]).toContain("1.250,50");
    });

    it("compras a plazos", () => {
        expect(INSTALLMENT_TEXTS.amountInvalid).toContain("1,250.50");
        expect(INSTALLMENT_TEXTS.amountRequired).toContain("1,250.50");
        setFormat({ locale: "pt-BR", currency: "BRL" });
        expect(INSTALLMENT_TEXTS.amountInvalid).toContain("1.250,50");
        expect(INSTALLMENT_TEXTS.amountRequired).toContain("1.250,50");
        expect(fieldText(INSTALLMENT_MESSAGES, "totalAmountInCents", "Required.")).toContain("1.250,50");
        expect(fieldText(INSTALLMENT_MESSAGES, "amountInCents", "Required.")).toContain("1.250,50");
    });

    it("cortes y pagos", () => {
        expect(CUTOFF_TEXTS.amountInvalid).toContain("1,250.50");
        setFormat({ locale: "es-CO", currency: "COP" });
        expect(CUTOFF_TEXTS.amountInvalid).toContain("1.250,50");
        expect(fieldText(CUTOFF_MESSAGES, "amountInCents", "Required.")).toContain("1.250,50");
    });

    it("pagos recurrentes", () => {
        expect(RECURRING_TEXTS.amountInvalid).toBe("Escribe un monto mayor que cero, por ejemplo 599.00.");
        setFormat({ locale: "es-AR", currency: "ARS" });
        expect(RECURRING_TEXTS.amountInvalid).toBe("Escribe un monto mayor que cero, por ejemplo 599,00.");
        expect(fieldText(RECURRING_MESSAGES, "amountInCents", "Required.")).toContain("599,00");
    });
});

describe("textos con el importe cero: usan la moneda vigente al mostrarse", () => {
    it("préstamos e inversiones", () => {
        expect(LI_TEXTS.loanForm.amountRequired).toBe("Escribe un monto válido, mayor a $0.00.");
        setFormat({ locale: "es-ES", currency: "EUR" });
        expect(LI_TEXTS.loanForm.amountRequired).toContain("0,00");
        expect(LI_TEXTS.loanForm.amountRequired).toContain("€");
        expect(fieldText(LI_MESSAGES, "amountInCents", "Required.")).toContain("€");
    });

    it("reportes", () => {
        expect(REPORTS_TEXTS.form.limitInvalid).toBe("Escribe un límite válido, mayor a $0.00.");
        setFormat({ locale: "en-US", currency: "USD" });
        expect(REPORTS_TEXTS.form.limitInvalid).toBe("Escribe un límite válido, mayor a $0.00.");
        setFormat({ locale: "pt-BR", currency: "BRL" });
        expect(REPORTS_TEXTS.form.limitInvalid).toContain("R$");
        expect(fieldText(REPORTS_MESSAGES, "limitAmountInCents", "Required.")).toContain("R$");
    });

    it("listas de compras (dos textos)", () => {
        expect(SHOPPING_TEXTS.itemForm.estimateInvalid).toBe(
            "Escribe un precio válido, mayor a $0.00, o déjalo vacío.",
        );
        expect(SHOPPING_TEXTS.purchase.priceInvalid).toBe("Escribe el total pagado, mayor a $0.00.");
        setFormat({ locale: "es-ES", currency: "EUR" });
        expect(SHOPPING_TEXTS.itemForm.estimateInvalid).toContain("0,00");
        expect(SHOPPING_TEXTS.purchase.priceInvalid).toContain("0,00");
        expect(fieldText(SHOPPING_MESSAGES, "priceInCents", "Required.")).toContain("0,00");
    });

    it("gastos del grupo", () => {
        expect(EXPENSE_TEXTS.zeroShare).toBe("Cada persona debe recibir al menos $0.01.");
        expect(REJECTION_TEXTS.share_below_minimum).toBe("Cada persona debe recibir al menos $0.01.");
        setFormat({ locale: "en-GB", currency: "GBP" });
        expect(EXPENSE_TEXTS.zeroShare).toBe("Cada persona debe recibir al menos £0.01.");
        expect(REJECTION_TEXTS.share_below_minimum).toBe("Cada persona debe recibir al menos £0.01.");
    });
});

describe("límite de cuenta", () => {
    it("el texto de ayuda no nombra una moneda", () => {
        expect(ACCOUNT_TEXTS.limitHint).toBe("Monto en tu moneda.");
        expect(ACCOUNT_TEXTS.limitHint).not.toMatch(/peso/i);
    });
});
