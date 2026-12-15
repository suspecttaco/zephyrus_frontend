import { translateValidationMessage, VALIDATION_FALLBACK } from "@app/core/api";
import { expandBackendMessages } from "@app/core/api/validation-messages.fixture";
import { GROUP_MESSAGES, GROUP_TEXTS } from "./groups-texts";

const ENGLISH = /\b(Must|Required|Invalid|Unknown|Cannot|The|Each|from|characters|items|value)\b/;
const FIELDS = ["name", "description", "userId", "role"];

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

describe("GROUP_MESSAGES", () => {
    it.each(FIELDS)("traduce todo mensaje del backend para %s sin inglés ni texto de reserva", (field) => {
        for (const message of expandBackendMessages()) {
            const text = translateValidationMessage(field, message, GROUP_MESSAGES);
            expect(text, `${field}: ${message}`).not.toBe(VALIDATION_FALLBACK);
            expect(text, `${field}: ${message}`).not.toMatch(ENGLISH);
        }
    });

    it.each([
        ["name", "Must be at least 1 characters.", "Escribe el nombre del grupo."],
        ["name", "Must be at most 200 characters.", "El nombre admite hasta 200 caracteres."],
        ["description", "Must be at most 1000 characters.", "La descripción admite hasta 1000 caracteres."],
        ["userId", "Invalid format.", "Escribe el identificador completo, como aparece en el perfil de la persona."],
        ["userId", "Required.", "Escribe el identificador completo, como aparece en el perfil de la persona."],
        ["role", "Invalid value.", "Elige un rol de la lista."],
    ])("%s: %j -> %j", (field, message, expected) => {
        expect(translateValidationMessage(field, message, GROUP_MESSAGES)).toBe(expected);
    });
});

describe("GROUP_TEXTS", () => {
    it("ningún texto está vacío ni en inglés", () => {
        const texts = flatten(GROUP_TEXTS);
        expect(texts.length).toBeGreaterThan(80);
        for (const text of texts) {
            expect(text.trim(), text).not.toBe("");
            expect(text, text).not.toMatch(ENGLISH);
        }
    });

    it("los diálogos y avisos coinciden literalmente con el spec", () => {
        expect(GROUP_TEXTS.deleteTitle("Casa")).toBe("¿Eliminar Casa?");
        expect(GROUP_TEXTS.deleteMessage).toBe(
            "El grupo dejará de aparecer para todos sus miembros. No se puede deshacer. Solo se puede eliminar si ya no tiene gastos, liquidaciones, préstamos ni deudas abiertas.",
        );
        expect(GROUP_TEXTS.deleteBlocked).toBe(
            "No se puede eliminar mientras el grupo tenga gastos, liquidaciones, préstamos activos o deudas abiertas. Resuélvelos y vuelve a intentarlo.",
        );
        expect(GROUP_TEXTS.removeTitle("Luis")).toBe("¿Quitar a Luis?");
        expect(GROUP_TEXTS.removeBlocked("Luis")).toBe(
            "No se pudo quitar a Luis: es el último administrador o todavía tiene gastos, liquidaciones, préstamos o deudas abiertas en el grupo.",
        );
        expect(GROUP_TEXTS.leaveTitle("Casa")).toBe("¿Abandonar Casa?");
        expect(GROUP_TEXTS.leaveBlocked).toBe(
            "No puedes salir: eres el último administrador o todavía tienes gastos, liquidaciones, préstamos o deudas abiertas en el grupo.",
        );
        expect(GROUP_TEXTS.roleConflict).toBe(
            "No se pudo cambiar el rol: el grupo necesita al menos un administrador.",
        );
        expect(GROUP_TEXTS.memberCount(1)).toBe("1 miembro");
        expect(GROUP_TEXTS.memberCount(3)).toBe("3 miembros");
    });
});
