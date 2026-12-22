import { translateValidationMessage, VALIDATION_FALLBACK } from "@app/core/api";
import { expandBackendMessages } from "@app/core/api/validation-messages.fixture";
import { MOVEMENT_MESSAGES, MOVEMENT_TEXTS } from "./movements-texts";

const ENGLISH = /\b(Must|Required|Invalid|Unknown|Cannot|The|Each|from|characters|items|value)\b/;
const FIELDS = ["amountInCents", "description", "category", "destinationAccountId", "date", "type"];

describe("MOVEMENT_MESSAGES", () => {
    it.each(FIELDS)("traduce todo mensaje del backend para %s sin inglés ni texto de reserva", (field) => {
        for (const message of expandBackendMessages()) {
            const text = translateValidationMessage(field, message, MOVEMENT_MESSAGES);
            expect(text, `${field}: ${message}`).not.toBe(VALIDATION_FALLBACK);
            expect(text, `${field}: ${message}`).not.toMatch(ENGLISH);
        }
    });

    it.each([
        ["amountInCents", "Must be at least 1 value.", "Escribe un monto mayor que cero, por ejemplo 1,250.50."],
        ["amountInCents", "Invalid type.", "Escribe un monto mayor que cero, por ejemplo 1,250.50."],
        ["amountInCents", "Must be at most 9007199254740991 value.", "El monto es demasiado grande."],
        ["description", "Must be at most 1000 characters.", "La descripción admite hasta 1000 caracteres."],
        ["category", "Invalid value.", "Elige una categoría de la lista."],
        ["destinationAccountId", "Invalid format.", "Elige la cuenta de destino."],
        ["date", "Invalid format.", "Escribe una fecha válida."],
    ])("%s: %j -> %j", (field, message, expected) => {
        expect(translateValidationMessage(field, message, MOVEMENT_MESSAGES)).toBe(expected);
    });

    it("«Must be earlier than to.» del rango tiene traducción genérica", () => {
        expect(translateValidationMessage("from", "Must be earlier than to.", MOVEMENT_MESSAGES)).toBe(
            "La fecha inicial debe ser anterior a la final.",
        );
    });
});

describe("MOVEMENT_TEXTS", () => {
    it("los textos de saldo y de límite coinciden literalmente con el spec", () => {
        expect(MOVEMENT_TEXTS.insufficientFunds("Nómina", "$1,500.00")).toBe(
            "Saldo insuficiente en «Nómina». Disponible: $1,500.00.",
        );
        expect(MOVEMENT_TEXTS.insufficientFundsField).toBe("El monto es mayor que el saldo disponible.");
        expect(MOVEMENT_TEXTS.creditExceeded("Oro", "$800.00")).toBe(
            "Excede el límite de crédito de «Oro». Crédito disponible: $800.00.",
        );
        expect(MOVEMENT_TEXTS.creditExceededField).toBe("El monto es mayor que el crédito disponible.");
    });

    it("los avisos de saldo y de límite sin importe omiten «Disponible»", () => {
        expect(MOVEMENT_TEXTS.insufficientFunds("Nómina", null)).toBe("Saldo insuficiente en «Nómina».");
        expect(MOVEMENT_TEXTS.creditExceeded("Oro", null)).toBe("Excede el límite de crédito de «Oro».");
    });

    it("el destino de una transferencia inválida tiene su texto y la categoría el genérico", () => {
        const destination = "The destination account is not valid for this movement.";
        expect(translateValidationMessage("destinationAccountId", destination, MOVEMENT_MESSAGES)).toBe(
            "Elige una cuenta de destino distinta de la de origen.",
        );
        expect(translateValidationMessage("category", "A transfer cannot have a category.", MOVEMENT_MESSAGES)).toBe(
            "Una transferencia no puede llevar categoría.",
        );
    });

    it("los textos de filtros, estados y formulario coinciden con el spec", () => {
        expect(MOVEMENT_TEXTS.rangeInvalid).toBe("La fecha inicial no puede ser posterior a la final.");
        expect(MOVEMENT_TEXTS.emptyTitle).toBe("Esta cuenta aún no tiene movimientos");
        expect(MOVEMENT_TEXTS.noResultsTitle).toBe("Ningún movimiento coincide con los filtros");
        expect(MOVEMENT_TEXTS.registered).toBe("Movimiento registrado.");
        expect(MOVEMENT_TEXTS.transferNeedsTwo).toBe("Necesitas al menos dos cuentas para transferir.");
        expect(MOVEMENT_TEXTS.accountGone).toBe("La cuenta ya no existe.");
        expect(MOVEMENT_TEXTS.reviewData).toBe("Revisa los datos e inténtalo de nuevo.");
        expect(MOVEMENT_TEXTS.formTitle).toBe("Nuevo movimiento");
        expect(MOVEMENT_TEXTS.editTitle).toBe("Editar movimiento");
    });

    it("los contadores distinguen singular y plural", () => {
        expect(MOVEMENT_TEXTS.count(1)).toBe("1 movimiento");
        expect(MOVEMENT_TEXTS.count(41)).toBe("41 movimientos");
        expect(MOVEMENT_TEXTS.resultCount(1)).toBe("1 resultado");
        expect(MOVEMENT_TEXTS.resultCount(3)).toBe("3 resultados");
    });
});

describe("textos de edición y eliminación", () => {
    it("cada motivo de bloqueo de borrado tiene texto en español y el de transferencia sugiere alternativas", () => {
        expect(Object.keys(MOVEMENT_TEXTS.deleteBlocked).sort()).toEqual([
            "cash_loan",
            "receivable",
            "reimbursement",
            "transfer",
        ]);
        expect(MOVEMENT_TEXTS.deleteBlocked.transfer).toBe(
            "Una transferencia no se puede eliminar; edítala o registra una transferencia en sentido contrario.",
        );
        for (const text of Object.values(MOVEMENT_TEXTS.deleteBlocked)) {
            expect(text).not.toMatch(ENGLISH);
        }
    });

    it("la confirmación nombra el registro, el monto y avisa que actualiza saldos", () => {
        expect(MOVEMENT_TEXTS.deleteMessage("Súper", "$1,250.00")).toBe(
            "Se eliminará «Súper» por $1,250.00. Es irreversible y actualiza el saldo de tus cuentas.",
        );
        expect(MOVEMENT_TEXTS.descriptionOnlyNote).toBe(
            "Solo la descripción de un préstamo en efectivo se puede editar.",
        );
    });
});

describe("MOVEMENT_TEXTS: pie de la lista de la cuenta", () => {
    it.each([
        [7, 11, "Mostrando 7 de 11 movimientos recientes"],
        [1, 1, "Mostrando 1 de 1 movimiento reciente"],
        [30, 30, "Mostrando 30 de 30 movimientos recientes"],
    ])("shownOf(%i, %i) -> %j", (shown, total, expected) => {
        expect(MOVEMENT_TEXTS.shownOf(shown, total)).toBe(expected);
    });

    it("textos del paginador", () => {
        expect(MOVEMENT_TEXTS.pagerLabel).toBe("Paginación de movimientos");
        expect(MOVEMENT_TEXTS.pagerPage(3)).toBe("Página 3");
        expect(MOVEMENT_TEXTS.pagerStatus(2, 5)).toBe("Página 2 de 5");
    });

    it("el grupo de filtros se llama «Filtrar movimientos»", () => {
        expect(MOVEMENT_TEXTS.filtersGroup).toBe("Filtrar movimientos");
    });
});
