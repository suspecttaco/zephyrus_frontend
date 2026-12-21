import { translateValidationMessage, VALIDATION_FALLBACK } from "@app/core/api";
import { expandBackendMessages } from "@app/core/api/validation-messages.fixture";
import { ACCOUNT_MESSAGES, ACCOUNT_TEXTS } from "./accounts-texts";

const ENGLISH = /\b(Must|Required|Invalid|Unknown|Cannot|The|Each|from|characters|items|value)\b/;
const FIELDS = ["name", "creditLimitInCents", "cutOffDay", "paymentDueDays", "cutOffDayPurchaseCycle"];

describe("ACCOUNT_MESSAGES", () => {
    it.each(FIELDS)("traduce todo mensaje del backend para %s sin inglés ni texto de reserva", (field) => {
        for (const message of expandBackendMessages()) {
            const text = translateValidationMessage(field, message, ACCOUNT_MESSAGES);
            expect(text, `${field}: ${message}`).not.toBe(VALIDATION_FALLBACK);
            expect(text, `${field}: ${message}`).not.toMatch(ENGLISH);
        }
    });

    it.each([
        ["name", "Required.", "Escribe el nombre de la cuenta."],
        ["name", "Must be at least 1 characters.", "Escribe el nombre de la cuenta."],
        ["name", "Must be at most 200 characters.", "El nombre admite hasta 200 caracteres."],
        ["creditLimitInCents", "Must be at least 1 value.", "Escribe un límite de crédito mayor que cero."],
        ["creditLimitInCents", "Invalid type.", "Escribe un límite de crédito mayor que cero."],
        ["cutOffDay", "Must be at most 31 value.", "El día de corte debe ser un número entero del 1 al 31."],
        ["paymentDueDays", "Must be at most 28 value.", "Los días para pagar deben ser un número entero del 1 al 28."],
        ["cutOffDayPurchaseCycle", "Invalid value.", "Elige una de las dos opciones."],
    ])("%s: %j -> %j", (field, message, expected) => {
        expect(translateValidationMessage(field, message, ACCOUNT_MESSAGES)).toBe(expected);
    });

    it("un campo sin reglas conocidas cae en la reserva del campo", () => {
        expect(translateValidationMessage("cutOffDay", "The value is invalid.", ACCOUNT_MESSAGES)).toBe(
            "El día de corte debe ser un número entero del 1 al 31.",
        );
    });
});

describe("ACCOUNT_TEXTS", () => {
    it("los textos de edición y baja coinciden literalmente con el spec", () => {
        expect(ACCOUNT_TEXTS.typeLocked).toBe("El tipo no se puede cambiar.");
        expect(ACCOUNT_TEXTS.updated).toBe("Cuenta actualizada.");
        expect(ACCOUNT_TEXTS.limitBelowDebt).toBe(
            "El límite no puede ser menor que la deuda usada más las compras a meses reservadas.",
        );
        expect(ACCOUNT_TEXTS.deleteTitle("Oro")).toBe('¿Eliminar "Oro"?');
        expect(ACCOUNT_TEXTS.deleteMessage).toBe(
            "Solo se pueden eliminar cuentas sin movimientos, sin compras a meses ni pagos recurrentes y con saldo en cero. Esta acción no se puede deshacer.",
        );
        expect(ACCOUNT_TEXTS.deleteConfirm).toBe("Eliminar cuenta");
        expect(ACCOUNT_TEXTS.deleted).toBe("Cuenta eliminada.");
        expect(ACCOUNT_TEXTS.deleteBlocked("Oro")).toBe(
            "No se puede eliminar «Oro»: tiene movimientos, compras a meses, pagos recurrentes o saldo distinto de cero.",
        );
        expect(ACCOUNT_TEXTS.deleteGone).toBe("La cuenta ya no existe.");
    });

    it("los avisos de corte distinguen singular, plural y hoy", () => {
        expect(ACCOUNT_TEXTS.cutOffInDays(1)).toBe("En 1 día");
        expect(ACCOUNT_TEXTS.cutOffInDays(5)).toBe("En 5 días");
        expect(ACCOUNT_TEXTS.pendingPayment("1 ene", 0)).toBe("Pago pendiente de tu último corte: vence 1 ene (hoy)");
        expect(ACCOUNT_TEXTS.pendingPayment("5 ene", 4)).toContain("(en 4 días)");
    });

    it("los textos de la lista y del detalle coinciden literalmente con el spec", () => {
        expect(ACCOUNT_TEXTS.listTitle).toBe("Mis cuentas privadas");
        expect(ACCOUNT_TEXTS.routeTitles.list).toBe("Cuentas · Zephyrus");
        expect(ACCOUNT_TEXTS.dueUnavailable).toBe(
            "No pudimos cargar los vencimientos; las tarjetas se ordenan por deuda.",
        );
        expect(ACCOUNT_TEXTS.registerMovement).toBe("Registrar movimiento");
        expect(ACCOUNT_TEXTS.installmentsSummary("$1,500.00", 3)).toBe("$1,500.00 · 3 compras");
        expect(ACCOUNT_TEXTS.installmentsSummary("$500.00", 1)).toBe("$500.00 · 1 compra");
        expect(ACCOUNT_TEXTS.showInstallments).toBe("Mostrar");
        expect(ACCOUNT_TEXTS.hideInstallments).toBe("Ocultar");
    });

    it.each([
        [0, "Vence hoy", "Corte hoy"],
        [1, "Vence en 1 día", "Corte en 1 día"],
        [5, "Vence en 5 días", "Corte en 5 días"],
    ])("las insignias de %i días distinguen hoy, singular y plural", (days, payment, cut) => {
        expect(ACCOUNT_TEXTS.paymentDueBadge(days)).toBe(payment);
        expect(ACCOUNT_TEXTS.overdueBadge(2)).toBe("Venció hace 2 días");
        expect(ACCOUNT_TEXTS.overdueBadge(1)).toBe("Venció hace 1 día");
        expect(ACCOUNT_TEXTS.cutOffBadge(days)).toBe(cut);
    });

    it.each([
        [1, "1 cuenta"],
        [2, "2 cuentas"],
        [12, "12 cuentas"],
    ])("el encabezado de sección cuenta %i como «%s»", (count, text) => {
        expect(ACCOUNT_TEXTS.typeCount(count)).toBe(text);
    });
});

describe("ACCOUNT_TEXTS de la lista", () => {
    it("la línea superior distingue una cuenta de varias", () => {
        expect(ACCOUNT_TEXTS.listKicker(1)).toBe("1 cuenta privada · Solo visible para ti");
        expect(ACCOUNT_TEXTS.listKicker(6)).toBe("6 cuentas privadas · Solo visibles para ti");
    });

    it("las etiquetas de la franja y los títulos de sección coinciden con el diseño", () => {
        expect(ACCOUNT_TEXTS.liquidity).toBe("Liquidez disponible (débito + efectivo)");
        expect(ACCOUNT_TEXTS.chargedDebtTotal).toBe("Deuda cargada en tarjetas");
        expect(ACCOUNT_TEXTS.availableCreditTotal).toBe("Crédito disponible total");
        expect(ACCOUNT_TEXTS.sectionTitles).toEqual({
            CREDIT: "Tarjetas de crédito",
            DEBIT: "Cuentas de débito",
            CASH: "Efectivo en mano",
        });
        expect(ACCOUNT_TEXTS.creditLimitTotal("$70,000.00")).toBe("Límite total $70,000.00");
    });

    it("los textos de la edición y del modal siguen el diseño", () => {
        expect(ACCOUNT_TEXTS.formCreateTitle).toBe("Agregar nueva cuenta");
        expect(ACCOUNT_TEXTS.formSubtitle).toBe(
            "Toda cuenta nueva empieza con saldo cero; el saldo cambia con tus movimientos.",
        );
        expect(ACCOUNT_TEXTS.formEditSubtitle).toBe(
            "Ajusta el nombre, límite de crédito y las reglas de corte de tu tarjeta.",
        );
        expect(ACCOUNT_TEXTS.detailOf("Oro")).toBe("Ver detalle de Oro");
        expect(ACCOUNT_TEXTS.addCash).toBe("+ Agregar efectivo");
    });
});
