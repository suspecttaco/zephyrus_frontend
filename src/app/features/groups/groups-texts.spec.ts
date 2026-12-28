import { translateValidationMessage, VALIDATION_FALLBACK } from "@app/core/api";
import { expandBackendMessages } from "@app/core/api/validation-messages.fixture";
import { GROUP_MESSAGES, GROUP_TEXTS } from "./groups-texts";

const ENGLISH = /\b(Must|Required|Invalid|Unknown|Cannot|The|Each|from|characters|items|value)\b/;
const FIELDS = ["name", "description", "email", "role"];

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
        ["email", "Invalid format.", "Escribe un correo válido."],
        ["email", "Required.", "Escribe un correo válido."],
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
            "No se pudo quitar a Luis: no hay otro administrador del hogar que pueda gestionarlo o todavía tiene gastos, liquidaciones, préstamos o deudas abiertas en el grupo.",
        );
        expect(GROUP_TEXTS.leaveTitle("Casa")).toBe("¿Abandonar Casa?");
        expect(GROUP_TEXTS.leaveBlocked).toBe(
            "No puedes salir: no hay otro administrador del hogar que pueda gestionarlo o todavía tienes gastos, liquidaciones, préstamos o deudas abiertas en el grupo.",
        );
        expect(GROUP_TEXTS.roleConflict).toBe(
            "No se pudo cambiar el rol: el hogar necesita otro administrador que pueda gestionarlo.",
        );
        expect(GROUP_TEXTS.memberCount(1)).toBe("1 miembro");
        expect(GROUP_TEXTS.memberCount(3)).toBe("3 miembros");
    });

    it("lista, vacío y detalle coinciden con las cadenas del mockup, incluidas las variantes por ancho", () => {
        expect(GROUP_TEXTS.listKicker).toBe("Hogar · Grupos");
        expect(GROUP_TEXTS.detailKicker).toBe("Hogar · Grupo familiar");
        expect(GROUP_TEXTS.listTitle).toBe("Grupo familiar");
        expect(GROUP_TEXTS.listSubtitle).toBe("Tus grupos y los roles que tienes en cada uno.");
        expect(GROUP_TEXTS.listRegion).toBe("Lista de grupos");
        expect(GROUP_TEXTS.shellTitle).toBe("Hogar");
        expect(GROUP_TEXTS.householdSectionsLabel).toBe("Secciones del hogar");
        expect(GROUP_TEXTS.householdSections).toEqual({
            expenses: "Gastos del grupo",
            balances: "Balances",
            settlements: "Liquidaciones",
        });
        expect(GROUP_TEXTS.sectionsLabel).toBe("Secciones del grupo");
        expect(GROUP_TEXTS.memberAction).toBe("Miembro");
        expect(GROUP_TEXTS.emptyTitle).toBe("Todavía no perteneces a ningún grupo");
        expect(GROUP_TEXTS.emptyMessage).toBe(
            "Crea tu primer grupo para compartir gastos con tu familia o con quienes vives.",
        );
        expect(GROUP_TEXTS.viewDetail).toBe("Ver detalle");
        expect(GROUP_TEXTS.createdOn("19 dic 2026")).toBe("Creado el 19 dic 2026");
        expect(GROUP_TEXTS.createdWithCount("19 dic 2026", "4 miembros")).toBe("Creado el 19 dic 2026 · 4 miembros");
        expect(GROUP_TEXTS.joinedOn("19 dic 2026")).toBe("Desde 19 dic 2026");
        expect(GROUP_TEXTS.roleLastAdmin).toBe("Nombra a otro administrador del hogar antes de cambiar este rol.");
        expect(GROUP_TEXTS.onlyAdminHelp).toBe(
            "Nombra a otro administrador del hogar antes de salir, o elimina el grupo.",
        );
        expect(GROUP_TEXTS.changeRoleFor("Miembro ·30ad")).toBe("Rol de Miembro ·30ad");
        expect(GROUP_TEXTS.householdActivated("Familia Gómez")).toBe("Hogar activo: Familia Gómez");
    });

    it("«Hacer activo» y las leyendas del administrador del sistema ya no existen", () => {
        const keys = Object.keys(GROUP_TEXTS);
        for (const key of ["makeActive", "makeActiveFor", "systemAdminLegend", "systemAdminNote"]) {
            expect(keys, key).not.toContain(key);
        }
    });
});
