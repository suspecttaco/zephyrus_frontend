import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { compareExpenseRejections, readExpenseRejectionMessages } from "./expense-rejection-messages.mjs";
import { EXPENSE_REJECTION_REASONS } from "../src/app/core/api/expense-rejection.ts";
import { BACKEND_EXPENSE_REJECTION_MESSAGES } from "../src/app/core/api/validation-messages.fixture.ts";

const HTTP = `
const OTHER = { a: "x" };

const EXPENSE_REJECTION_MESSAGES: Record<ExpenseRejectionReason, string> = {
    split_mismatch: "The shares do not add up to the required total.",
    unknown_category: "The category does not exist.",
};

function expenseRejection() {}
`;

describe("readExpenseRejectionMessages", () => {
    test("lee las causas y sus textos del bloque", () => {
        assert.deepEqual(readExpenseRejectionMessages(HTTP), {
            split_mismatch: "The shares do not add up to the required total.",
            unknown_category: "The category does not exist.",
        });
    });

    test("falla con un mensaje claro si el bloque no existe", () => {
        assert.throws(() => readExpenseRejectionMessages("const OTHER = {};\n"), {
            message: "No se encontró EXPENSE_REJECTION_MESSAGES en http.ts",
        });
    });

    test("falla si el bloque está vacío", () => {
        assert.throws(() => readExpenseRejectionMessages("const EXPENSE_REJECTION_MESSAGES = {\n};\n"), {
            message: "EXPENSE_REJECTION_MESSAGES de http.ts no contiene mensajes",
        });
    });
});

describe("compareExpenseRejections", () => {
    test("sin diferencias con el catálogo del cliente", () => {
        assert.deepEqual(
            compareExpenseRejections(
                { ...BACKEND_EXPENSE_REJECTION_MESSAGES },
                EXPENSE_REJECTION_REASONS,
                BACKEND_EXPENSE_REJECTION_MESSAGES,
            ),
            [],
        );
    });

    test("una causa de más en el backend sale como nueva", () => {
        const differences = compareExpenseRejections(
            { ...BACKEND_EXPENSE_REJECTION_MESSAGES, other_cause: "Other." },
            EXPENSE_REJECTION_REASONS,
            BACKEND_EXPENSE_REJECTION_MESSAGES,
        );
        assert.deepEqual(differences, [
            "Nuevo en el backend (reasons): other_cause",
            "Nuevo en el backend (rejections): other_cause: Other.",
        ]);
    });

    test("quitar una causa del fixture sale como nueva en el backend", () => {
        const fixture = { ...BACKEND_EXPENSE_REJECTION_MESSAGES };
        delete fixture.split_required;
        const differences = compareExpenseRejections(
            { ...BACKEND_EXPENSE_REJECTION_MESSAGES },
            EXPENSE_REJECTION_REASONS,
            fixture,
        );
        assert.deepEqual(differences, [
            "Nuevo en el backend (rejections): split_required: Changing the amount requires a new split.",
        ]);
    });

    test("una causa que el backend quitó sale como ausente", () => {
        const backend = { ...BACKEND_EXPENSE_REJECTION_MESSAGES };
        delete backend.share_below_minimum;
        const differences = compareExpenseRejections(
            backend,
            EXPENSE_REJECTION_REASONS,
            BACKEND_EXPENSE_REJECTION_MESSAGES,
        );
        assert.deepEqual(differences, [
            "Ausente en el backend (reasons): share_below_minimum",
            "Ausente en el backend (rejections): share_below_minimum: Every share must be at least one cent.",
        ]);
    });

    test("un texto cambiado en el backend sale como nuevo", () => {
        const differences = compareExpenseRejections(
            { ...BACKEND_EXPENSE_REJECTION_MESSAGES, unknown_category: "Changed." },
            EXPENSE_REJECTION_REASONS,
            BACKEND_EXPENSE_REJECTION_MESSAGES,
        );
        assert.deepEqual(differences, ["Nuevo en el backend (rejections): unknown_category: Changed."]);
    });
});
