import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compareExpenseRejections, readExpenseRejectionMessages } from "./expense-rejection-messages.mjs";

const BACKEND_FILE = resolve(import.meta.dirname, "../../backend/src/presentation/request-validation.ts");
const HTTP_FILE = resolve(import.meta.dirname, "../../backend/src/presentation/http.ts");
const PAY_INSTALLMENT_FILE = resolve(import.meta.dirname, "../../backend/src/application/use-cases/pay-installment.ts");
const REJECTION_FILE = resolve(import.meta.dirname, "../src/app/core/api/expense-rejection.ts");
const FIXTURE_FILE = resolve(import.meta.dirname, "../src/app/core/api/validation-messages.fixture.ts");

function functionBody(source, name) {
    const start = source.indexOf(`function ${name}(`);
    if (start === -1) {
        throw new Error(`No se encontró ${name}() en request-validation.ts`);
    }
    const open = source.indexOf("{", source.indexOf(")", start));
    let depth = 0;
    for (let index = open; index < source.length; index++) {
        if (source[index] === "{") depth++;
        if (source[index] === "}" && --depth === 0) {
            return source.slice(open, index + 1);
        }
    }
    throw new Error(`Llaves sin cerrar en ${name}()`);
}

function messageLiterals(code) {
    const found = [];
    for (const match of code.matchAll(/"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
        const text =
            match[1] ??
            match[2].replace(/\$\{[^}]*\}/g, (expr, offset, whole) => {
                const previous = whole.slice(0, offset);
                return previous.endsWith("Must be at least ") || previous.endsWith("Must be at most ")
                    ? "{n}"
                    : "{unit}";
            });
        if (/^[A-Za-z].*\.$/.test(text) && text.includes(" ")) {
            found.push(text);
        } else if (text === "Required." || text === "Invalid type." || text === "Invalid format.") {
            found.push(text);
        }
    }
    return found;
}

function unitLiterals(source) {
    return [...functionBody(source, "unit").matchAll(/return "([a-z]+)"/g)].map((match) => match[1]);
}

try {
    const source = await readFile(BACKEND_FILE, "utf8");
    const customBlock = /const CUSTOM_MESSAGES[^{]*\{([\s\S]*?)\n\};/.exec(source);
    if (!customBlock) {
        throw new Error("No se encontró CUSTOM_MESSAGES en request-validation.ts");
    }
    const fallback = /const FALLBACK_MESSAGE = "([^"]*)"/.exec(source);
    if (!fallback) {
        throw new Error("No se encontró FALLBACK_MESSAGE en request-validation.ts");
    }
    const httpSource = await readFile(HTTP_FILE, "utf8");
    const transferBlock = /const TRANSFER_FIELD_MESSAGES[^{]*\{([\s\S]*?)\n\};/.exec(httpSource);
    if (!transferBlock) {
        throw new Error("No se encontró TRANSFER_FIELD_MESSAGES en http.ts");
    }
    const rejections = readExpenseRejectionMessages(httpSource);
    const bounds = new Set();
    const fixed = new Set([fallback[1]]);
    for (const match of customBlock[1].matchAll(/:\s*"([^"]*)"/g)) {
        fixed.add(match[1]);
    }
    for (const match of transferBlock[1].matchAll(/:\s*"([^"]*)"/g)) {
        fixed.add(match[1]);
    }
    for (const text of [
        ...messageLiterals(functionBody(source, "messageFor")),
        ...messageLiterals(functionBody(source, "issuesToDetails")),
    ]) {
        (text.includes("{n}") ? bounds : fixed).add(text);
    }
    const paySource = await readFile(PAY_INSTALLMENT_FILE, "utf8");
    const conflictBlock = /const CONFLICT_MESSAGES[^{]*\{([\s\S]*?)\n\}/.exec(paySource);
    if (!conflictBlock) {
        throw new Error("No se encontró CONFLICT_MESSAGES en pay-installment.ts");
    }
    const conflicts = [...conflictBlock[1].matchAll(/:\s*"([^"]*)"/g)].map((match) => match[1]);
    if (conflicts.length === 0) {
        throw new Error("CONFLICT_MESSAGES de pay-installment.ts no contiene mensajes");
    }
    const backend = {
        conflicts: [...new Set(conflicts)].sort(),
        fixed: [...fixed].sort(),
        bounds: [...bounds].sort(),
        units: [...new Set(unitLiterals(source))].sort(),
    };

    const fixture = await import(pathToFileURL(FIXTURE_FILE).href);
    const known = {
        conflicts: [...fixture.BACKEND_INSTALLMENT_CONFLICT_MESSAGES].sort(),
        fixed: [...fixture.BACKEND_FIXED_MESSAGES].sort(),
        bounds: [...fixture.BACKEND_BOUND_TEMPLATES].sort(),
        units: [...fixture.BACKEND_BOUND_UNITS].sort(),
    };

    const { EXPENSE_REJECTION_REASONS } = await import(pathToFileURL(REJECTION_FILE).href);
    const differences = compareExpenseRejections(
        rejections,
        EXPENSE_REJECTION_REASONS,
        fixture.BACKEND_EXPENSE_REJECTION_MESSAGES,
    );
    for (const key of Object.keys(backend)) {
        for (const item of backend[key]) {
            if (!known[key].includes(item)) differences.push(`Nuevo en el backend (${key}): ${item}`);
        }
        for (const item of known[key]) {
            if (!backend[key].includes(item)) differences.push(`Ausente en el backend (${key}): ${item}`);
        }
    }
    if (differences.length > 0) {
        console.error("Los mensajes de validación del backend cambiaron respecto al catálogo del frontend:");
        for (const line of differences) console.error(`  ${line}`);
        console.error("Actualiza validation-messages.fixture.ts y las traducciones de validation-messages.ts.");
        process.exit(1);
    }
    console.log(
        `Catálogo de mensajes al día: ${String(backend.fixed.length)} fijos, ${String(backend.bounds.length)} con límite, ${String(backend.units.length)} unidades, ${String(backend.conflicts.length)} de conflicto de ciclo y ${String(Object.keys(rejections).length)} causas de rechazo de gastos.`,
    );
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}
