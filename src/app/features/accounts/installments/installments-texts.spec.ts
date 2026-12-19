import { GENERIC_VALIDATION_MESSAGES, translateValidationMessage } from "@app/core/api";
import { ApiError } from "@app/core/api";
import { BACKEND_INSTALLMENT_CONFLICT_MESSAGES } from "@app/core/api/validation-messages.fixture";
import {
    conflictReasonOf,
    CYCLE_CONFLICT_MESSAGES,
    INSTALLMENT_MESSAGES,
    INSTALLMENT_TEXTS,
} from "./installments-texts";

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

    it("las confirmaciones de pago y cancelación coinciden literalmente", () => {
        expect(INSTALLMENT_TEXTS.payTitle(2, 6)).toBe("Pagar la mensualidad 2 de 6");
        expect(INSTALLMENT_TEXTS.payMessage("$500.00", "Oro", "Refrigerador")).toBe(
            "Se cargará $500.00 a «Oro» como un egreso por la mensualidad de este ciclo de «Refrigerador». Esta acción no se puede deshacer.",
        );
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

    it("pluraliza avisos y contadores", () => {
        expect(INSTALLMENT_TEXTS.advancedCount(2, "$1,000.00")).toBe("Se adelantaron 2 mensualidades: $1,000.00.");
        expect(INSTALLMENT_TEXTS.advancedCount(1, "$500.00")).toBe("Se adelantó 1 mensualidad: $500.00.");
        expect(INSTALLMENT_TEXTS.purchaseCount(1)).toBe("1 compra");
        expect(INSTALLMENT_TEXTS.purchaseCount(3)).toBe("3 compras");
        expect(INSTALLMENT_TEXTS.monthsOf(1, "$1.00")).toBe("1 mensualidad de $1.00");
        expect(INSTALLMENT_TEXTS.cutOffInDays(9)).toBe("Faltan 9 días");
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

describe("motivo del 409 de pagar", () => {
    const conflict = (field: string, message: string, status = 409) =>
        new ApiError(status, "conflict", "x", [{ field, message }]);

    it("el catálogo del cliente cubre exactamente los mensajes vigilados del backend", () => {
        expect(Object.keys(CYCLE_CONFLICT_MESSAGES).sort()).toEqual([...BACKEND_INSTALLMENT_CONFLICT_MESSAGES].sort());
    });

    it.each([
        ["the installment of the current cycle is already charged", "CYCLE_CHARGED"],
        [
            "an installment of this purchase was already charged for the cycle that closes today",
            "CHARGED_FOR_CLOSING_CYCLE",
        ],
    ])("%s → %s", (message, reason) => {
        expect(conflictReasonOf(conflict("installmentPurchase", message))).toBe(reason);
    });

    it.each([
        ["campo distinto", conflict("other", "the installment of the current cycle is already charged")],
        ["mensaje desconocido", conflict("installmentPurchase", "new")],
        [
            "otro estado",
            conflict("installmentPurchase", "the installment of the current cycle is already charged", 400),
        ],
        ["sin details", new ApiError(409, "conflict", "x")],
        ["no es ApiError", new Error("x")],
    ])("%s → null", (_name, error) => {
        expect(conflictReasonOf(error)).toBeNull();
    });

    it("leyenda y aviso por motivo", () => {
        expect(INSTALLMENT_TEXTS.cycleConflictLegend("CYCLE_CHARGED", "15 ene 2027")).toBe(
            "La mensualidad de este ciclo ya está cargada. Próximo cargo: 15 ene 2027.",
        );
        expect(INSTALLMENT_TEXTS.cycleConflictLegend("CHARGED_FOR_CLOSING_CYCLE", "18 feb 2027")).toBe(
            "Hoy es día de corte y ya se cargó una mensualidad del ciclo que cierra hoy. Próximo cargo: 18 feb 2027.",
        );
        expect(INSTALLMENT_TEXTS.cycleConflictNotice("CYCLE_CHARGED")).toBe(INSTALLMENT_TEXTS.cycleAlreadyCharged);
    });
});
