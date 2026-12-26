import { GENERIC_VALIDATION_MESSAGES, translateValidationMessage } from "@app/core/api";
import { INSTALLMENT_MESSAGES, INSTALLMENT_TEXTS } from "./installments-texts";

const t = (field: string, message: string) => translateValidationMessage(field, message, INSTALLMENT_MESSAGES);

describe("INSTALLMENT_TEXTS", () => {
    it("el 409 del alta lleva el disponible de la respuesta, con 0 o sin él", () => {
        expect(INSTALLMENT_TEXTS.creditLimit("Oro", "$1,000.02", "$250.00")).toBe(
            "No hay crédito suficiente en «Oro» para reservar $1,000.02. Disponible: $250.00.",
        );
        expect(INSTALLMENT_TEXTS.creditLimit("Oro", "$1,000.02", "$0.00")).toContain("Disponible: $0.00.");
        expect(INSTALLMENT_TEXTS.creditLimit("Oro", "$1,000.02", null)).toBe(
            "No hay crédito suficiente en «Oro» para reservar $1,000.02.",
        );
        expect(INSTALLMENT_TEXTS.creditLimitField).toBe("La deuda de la compra es mayor que el crédito disponible.");
        expect(INSTALLMENT_TEXTS.invalidCard).toBe("Elige una tarjeta de crédito válida.");
    });

    it("la confirmación de cancelación y los avisos del adelanto coinciden literalmente", () => {
        expect(INSTALLMENT_TEXTS.cancelTitle("Refrigerador")).toBe("¿Cancelar «Refrigerador»?");
        expect(INSTALLMENT_TEXTS.cancelMessage("Oro", "Refrigerador")).toBe(
            "Se libera el crédito reservado y se abona a «Oro» lo ya cargado o adelantado con un movimiento «Reembolso: Refrigerador». Los cargos hechos no se borran. Esta acción no se puede deshacer.",
        );
        expect(INSTALLMENT_TEXTS.cancelled).toBe(
            "Plan cancelado. El reembolso aparece en los movimientos de la tarjeta.",
        );
        expect(INSTALLMENT_TEXTS.advanceConflict(3)).toBe(
            "Ya no puedes adelantar tanto: quedan 3 mensualidades por cargar.",
        );
        expect(INSTALLMENT_TEXTS.advanceConflict(1)).toContain("queda 1 mensualidad");
    });

    it("el subtítulo del alta y el monto con una sola mensualidad hablan del cargo al inicio del ciclo", () => {
        expect(INSTALLMENT_TEXTS.formSubtitleCycle).toBe(
            "La primera mensualidad se carga hoy y las demás al inicio de cada ciclo.",
        );
        expect(INSTALLMENT_TEXTS.formSubtitle).toBe("Reserva tu crédito y se cobra mes a mes.");
        expect(INSTALLMENT_TEXTS.onlyOneLeft).toBe("Solo queda una mensualidad: adelántala por mensualidades.");
    });

    it("pluraliza avisos y contadores", () => {
        expect(INSTALLMENT_TEXTS.advancedCount(2, "$1,000.00")).toBe("Se adelantaron 2 mensualidades: $1,000.00.");
        expect(INSTALLMENT_TEXTS.advancedCount(1, "$500.00")).toBe("Se adelantó 1 mensualidad: $500.00.");
        expect(INSTALLMENT_TEXTS.purchaseCount(1)).toBe("1 compra");
        expect(INSTALLMENT_TEXTS.purchaseCount(3)).toBe("3 compras");
        expect(INSTALLMENT_TEXTS.monthsOf(1, "$1.00")).toBe("1 mensualidad de $1.00");
        expect(INSTALLMENT_TEXTS.activePlans(0)).toBe("Sin planes activos");
    });
});

describe("INSTALLMENT_MESSAGES", () => {
    it.each([
        ["description", "Required.", "Escribe qué compraste."],
        ["description", "Must be at least 1 characters.", "Escribe qué compraste."],
        ["description", "Must be at most 1000 characters.", "La descripción admite hasta 1000 caracteres."],
        ["totalAmountInCents", "Must be at least 1 value.", "Escribe un monto mayor que cero, por ejemplo 1,250.50."],
        ["totalInstallments", "Must be at most 120 value.", "Escribe un número entero de mensualidades entre 1 y 120."],
        ["totalInstallments", "Must be at least 1 value.", "Escribe un número entero de mensualidades entre 1 y 120."],
        ["count", "Must be at least 1 value.", "Elige un número entero de mensualidades, de 1 en adelante."],
        ["amountInCents", "Required.", "Escribe un monto mayor que cero, por ejemplo 1,250.50."],
        [
            "monthlyPaymentInCents",
            "Must equal the total amount divided by the installments, rounded up.",
            "La mensualidad no coincide con el monto entre las mensualidades. Vuelve a intentarlo.",
        ],
    ])("traduce %s: «%s»", (field, message, expected) => {
        expect(t(field, message)).toBe(expected);
    });

    it("lo no listado cae al texto genérico y las claves extra a «no se reconoce»", () => {
        expect(t("amountInCents", "Invalid format.")).toBe(GENERIC_VALIDATION_MESSAGES.invalid_format);
        expect(t("extra", "Unknown field.")).toBe(GENERIC_VALIDATION_MESSAGES.unknown_field);
    });
});
