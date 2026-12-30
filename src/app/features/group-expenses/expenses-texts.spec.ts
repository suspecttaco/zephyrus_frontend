import { EXPENSE_REJECTION_REASONS, translateValidationMessage, VALIDATION_FALLBACK } from "@app/core/api";
import { expandBackendMessages } from "@app/core/api/validation-messages.fixture";
import { EXPENSE_MESSAGES, EXPENSE_TEXTS, REJECTION_TEXTS } from "./expenses-texts";

const ENGLISH = /\b(Must|Required|Invalid|Unknown|Cannot|The|Each|from|characters|items|value)\b/;
const FIELDS = ["description", "amountInCents", "categoryId", "date", "notes", "paidBy"];

function flatten(value: unknown): string[] {
    if (typeof value === "string") {
        return [value];
    }
    if (typeof value === "function") {
        return [(value as (...args: unknown[]) => string)("Casa", "Lector", 3)].filter(
            (text) => typeof text === "string",
        );
    }
    if (value !== null && typeof value === "object") {
        return Object.values(value).flatMap(flatten);
    }
    return [];
}

describe("EXPENSE_MESSAGES", () => {
    it.each(FIELDS)("traduce todo mensaje del backend para %s sin inglés ni texto de reserva", (field) => {
        for (const message of expandBackendMessages()) {
            const text = translateValidationMessage(field, message, EXPENSE_MESSAGES);
            expect(text, `${field}: ${message}`).not.toBe(VALIDATION_FALLBACK);
            expect(text, `${field}: ${message}`).not.toMatch(ENGLISH);
        }
    });

    it.each([
        ["description", "Must be at most 200 characters.", "La descripción admite hasta 200 caracteres."],
        ["description", "Must be at least 1 characters.", "Escribe la descripción del gasto."],
        ["amountInCents", "Must be at least 1 value.", "Escribe un monto mayor que cero."],
        ["categoryId", "Invalid format.", "Elige una categoría."],
        ["notes", "Must be at most 1000 characters.", "Las notas admiten hasta 1000 caracteres."],
        ["participants", "Each user may appear only once.", "Cada persona puede aparecer una sola vez."],
        ["participants", "Must be at least 1 items.", "Agrega al menos un elemento."],
        ["participants.0.amountInCents", "Must be at least 1 value.", "El valor debe ser como mínimo 1."],
        ["grupo", "Required.", "Este campo es obligatorio."],
        ["mes", "Invalid format.", "El formato no es válido."],
    ])("%s: %j -> %j", (field, message, expected) => {
        expect(translateValidationMessage(field, message, EXPENSE_MESSAGES)).toBe(expected);
    });
});

describe("EXPENSE_TEXTS", () => {
    it("ningún texto está vacío ni en inglés", () => {
        const texts = flatten(EXPENSE_TEXTS);
        expect(texts.length).toBeGreaterThan(90);
        for (const text of texts) {
            expect(text.trim(), text).not.toBe("");
            expect(text, text).not.toMatch(ENGLISH);
        }
    });

    it("los textos fijados por el spec", () => {
        expect(EXPENSE_TEXTS.mustSum("$1,860.00")).toBe("La división debe sumar $1,860.00");
        expect(EXPENSE_TEXTS.readOnlyNotice).toBe(
            "Tu rol en este hogar es de solo lectura: no puedes registrar gastos.",
        );
        expect(EXPENSE_TEXTS.unknownResult).toBe(
            "No pudimos confirmar si el gasto se guardó. Puedes volver a enviarlo: si ya estaba guardado, no se duplicará.",
        );
        expect(EXPENSE_TEXTS.expenseReplayConflict).toBe(
            "Este envío ya se había guardado y el gasto cambió o se eliminó. Revisa la lista antes de volver a enviarlo.",
        );
        expect(EXPENSE_TEXTS.zeroShare).toBe("Cada persona debe recibir al menos $0.01.");
        expect(EXPENSE_TEXTS.householdChanged).toBe("Cambiaste de hogar: revisa quién paga y cómo se divide.");
    });

    it("los textos de la lista y el detalle calcados del mockup", () => {
        expect(EXPENSE_TEXTS.listKicker("Familia Gómez")).toBe("Hogar · Familia Gómez");
        expect(EXPENSE_TEXTS.listTitle).toBe("Gastos del grupo");
        expect(EXPENSE_TEXTS.backToHome).toBe("Volver a hogar");
        expect(EXPENSE_TEXTS.totalMonthDesktop).toBe("Total del mes:");
        expect(EXPENSE_TEXTS.totalMonthMobile).toBe("Total del mes");
        expect(EXPENSE_TEXTS.totalOfCategory("Renta")).toBe("Total de Renta");
        expect(EXPENSE_TEXTS.totalAll).toBe("Total");
        expect(EXPENSE_TEXTS.totalUnavailable).toBe("—");
        expect("totalCount" in EXPENSE_TEXTS).toBe(false);
        expect("totalFailed" in EXPENSE_TEXTS).toBe(false);
        expect("zeroNote" in EXPENSE_TEXTS).toBe(false);
        expect(EXPENSE_TEXTS.detailShellTitle).toBe("Detalle del gasto");
        expect(EXPENSE_TEXTS.participationsRegion).toBe("Participaciones");
    });
});

describe("REJECTION_TEXTS", () => {
    it("tiene un texto por cada causa del backend y el del pagador", () => {
        expect(Object.keys(REJECTION_TEXTS).sort()).toEqual(
            [
                ...EXPENSE_REJECTION_REASONS.filter(
                    (reason) => reason !== "unknown_category" && reason !== "category_archived",
                ),
                "not_a_member_payer",
            ].sort(),
        );
    });

    it("textos exactos en español", () => {
        expect(REJECTION_TEXTS.split_mismatch("$12.00")).toBe("La división debe sumar $12.00.");
        expect(REJECTION_TEXTS.not_a_member_payer).toBe("Quien pagó ya no pertenece al hogar. Elige a otra persona.");
        expect(REJECTION_TEXTS.not_a_member("Luis")).toBe("Luis ya no pertenece al hogar.");
        expect(REJECTION_TEXTS.group_deleted).toBe("Este hogar ya no existe.");
        expect(REJECTION_TEXTS.unknown_shopping_list).toBe("La lista de compras ya no existe en este hogar.");
        expect(REJECTION_TEXTS.split_required).toBe("Si cambias el monto, vuelve a dividir el gasto.");
        expect(REJECTION_TEXTS.share_below_minimum).toBe("Cada persona debe recibir al menos $0.01.");
    });

    it("ningún texto queda en inglés ni vacío", () => {
        for (const text of flatten(REJECTION_TEXTS)) {
            expect(text.trim(), text).not.toBe("");
            expect(text, text).not.toMatch(ENGLISH);
        }
    });
});
