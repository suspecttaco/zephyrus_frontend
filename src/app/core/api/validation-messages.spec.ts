import {
    classifyValidationMessage,
    GENERIC_VALIDATION_MESSAGES,
    translateValidationMessage,
    VALIDATION_FALLBACK,
    type ValidationMessageSet,
    type ValidationRule,
} from "./validation-messages";
import { BACKEND_FIXED_MESSAGES, expandBackendMessages } from "./validation-messages.fixture";

const ENGLISH = /\b(Must|Required|Invalid|Unknown|Cannot|The|Each|from|characters|items|value)\b/;

describe("classifyValidationMessage", () => {
    it("clasifica cada mensaje real del backend", () => {
        for (const message of expandBackendMessages()) {
            expect(classifyValidationMessage(message), message).not.toBeNull();
        }
    });

    it("clasifica los paramétricos por regla y número", () => {
        expect(classifyValidationMessage("Must be at least 1 characters.")).toEqual({ rule: "min_length", n: "1" });
        expect(classifyValidationMessage("Must be at most 254 characters.")).toEqual({ rule: "max_length", n: "254" });
        expect(classifyValidationMessage("Must be at least 2 items.")).toEqual({ rule: "min_items", n: "2" });
        expect(classifyValidationMessage("Must be at most 20 items.")).toEqual({ rule: "max_items", n: "20" });
        expect(classifyValidationMessage("Must be at least 0.01 value.")).toEqual({ rule: "min_value", n: "0.01" });
        expect(classifyValidationMessage("Must be at most 1000000 value.")).toEqual({
            rule: "max_value",
            n: "1000000",
        });
    });

    it("clasifica las dos frases de la transferencia", () => {
        expect(classifyValidationMessage("The destination account is not valid for this movement.")).toEqual({
            rule: "transfer_destination_invalid",
        });
        expect(classifyValidationMessage("A transfer cannot have a category.")).toEqual({ rule: "transfer_category" });
    });

    it("los mensajes de bytes no se confunden con los de caracteres", () => {
        expect(classifyValidationMessage("Must be at least 8 bytes long.")).toEqual({ rule: "password_min_bytes" });
    });

    it("devuelve null para textos desconocidos o con relleno", () => {
        expect(classifyValidationMessage("Something else")).toBeNull();
        expect(classifyValidationMessage("Must be at least 8 characters. extra")).toBeNull();
        expect(classifyValidationMessage("")).toBeNull();
    });
});

describe("translateValidationMessage", () => {
    it("traduce todo mensaje conocido sin caer en la reserva ni dejar inglés", () => {
        for (const message of expandBackendMessages()) {
            const text = translateValidationMessage("campo", message);
            expect(text, message).not.toBe(VALIDATION_FALLBACK);
            expect(text, message).not.toMatch(ENGLISH);
        }
    });

    it("traduce las frases de la transferencia con el texto literal", () => {
        expect(
            translateValidationMessage(
                "destinationAccountId",
                "The destination account is not valid for this movement.",
            ),
        ).toBe("La cuenta de destino no es válida para este movimiento.");
        expect(translateValidationMessage("category", "A transfer cannot have a category.")).toBe(
            "Una transferencia no puede llevar categoría.",
        );
    });

    it("no agrega al catálogo los textos de los 409 de fondos", () => {
        expect(classifyValidationMessage("The amount exceeds the available balance.")).toBeNull();
        expect(classifyValidationMessage("The amount exceeds the available credit.")).toBeNull();
    });

    it("interpola N de la respuesta con singular y plural", () => {
        expect(translateValidationMessage("x", "Must be at least 1 characters.")).toBe(
            "Este campo no puede estar vacío.",
        );
        expect(translateValidationMessage("x", "Must be at least 5 characters.")).toBe(
            "Escribe al menos 5 caracteres.",
        );
        expect(translateValidationMessage("x", "Must be at most 254 characters.")).toBe(
            "Escribe como máximo 254 caracteres.",
        );
        expect(translateValidationMessage("x", "Must be at least 1 items.")).toBe("Agrega al menos un elemento.");
        expect(translateValidationMessage("x", "Must be at least 3 items.")).toBe("Agrega al menos 3 elementos.");
        expect(translateValidationMessage("x", "Must be at most 20 items.")).toBe("Agrega como máximo 20 elementos.");
        expect(translateValidationMessage("x", "Must be at least 10 value.")).toBe("El valor debe ser como mínimo 10.");
        expect(translateValidationMessage("x", "Must be at most 99 value.")).toBe("El valor debe ser como máximo 99.");
    });

    it("cada regla tiene texto genérico", () => {
        const rules = Object.keys(GENERIC_VALIDATION_MESSAGES) as ValidationRule[];
        expect(rules).toHaveLength(35);
        for (const rule of rules) {
            const text = GENERIC_VALIDATION_MESSAGES[rule];
            expect(typeof text === "function" ? text("3") : text, rule).not.toBe("");
        }
    });

    const set: ValidationMessageSet = {
        fields: { password: { required: "Escribe tu contraseña.", max_length: (n) => `Hasta ${n}.` } },
        fieldFallbacks: { password: "Revisa tu contraseña." },
    };

    it("prefiere el texto del campo para la regla", () => {
        expect(translateValidationMessage("password", "Required.", set)).toBe("Escribe tu contraseña.");
        expect(translateValidationMessage("password", "Must be at most 12 characters.", set)).toBe("Hasta 12.");
    });

    it("sin texto de campo usa el genérico de la regla", () => {
        expect(translateValidationMessage("password", "Must contain at least one digit.", set)).toBe(
            "La contraseña debe incluir al menos un número.",
        );
    });

    it("desconocido o reserva del backend usa la reserva del campo y luego la global", () => {
        expect(translateValidationMessage("password", "Boom", set)).toBe("Revisa tu contraseña.");
        expect(translateValidationMessage("password", "The value is invalid.", set)).toBe("Revisa tu contraseña.");
        expect(translateValidationMessage("otro", "Boom", set)).toBe(VALIDATION_FALLBACK);
        expect(translateValidationMessage("otro", "The value is invalid.", set)).toBe("Este dato no es válido.");
        expect(translateValidationMessage("otro", "Boom")).toBe("Revisa este dato.");
    });

    it("nunca interpola el nombre de campo del servidor", () => {
        const text = translateValidationMessage("<script>alert(1)</script>", "Boom");
        expect(text).toBe(VALIDATION_FALLBACK);
        expect(translateValidationMessage("evil", "Required.")).not.toContain("evil");
    });

    it("campos como __proto__ o constructor no tocan el prototipo", () => {
        expect(translateValidationMessage("__proto__", "Required.", set)).toBe("Este campo es obligatorio.");
        expect(translateValidationMessage("constructor", "Boom", set)).toBe(VALIDATION_FALLBACK);
    });

    it("el fixture cubre los 29 mensajes fijos", () => {
        expect(BACKEND_FIXED_MESSAGES).toHaveLength(29);
    });
});

describe("alta de miembros", () => {
    it("traduce la razón de cuerpo con userId y email a la vez o sin ninguno", () => {
        expect(translateValidationMessage("body", "Provide exactly one of userId or email.")).toBe(
            "Indica un correo o elige a una persona.",
        );
    });
});
