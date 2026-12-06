import { expect, test, type APIRequestContext } from "@playwright/test";
import { LOGIN_MESSAGES, REGISTER_MESSAGES } from "../src/app/features/auth/auth-texts";
import {
    classifyValidationMessage,
    translateValidationMessage,
    VALIDATION_FALLBACK,
    type ValidationMessageSet,
} from "../src/app/core/api/validation-messages";

interface Detail {
    field: string;
    message: string;
}

const ENGLISH = /\b(Must|Required|Invalid|Unknown|Cannot|The value|at least|at most)\b/;

async function details(request: APIRequestContext, path: string, data: unknown): Promise<Detail[]> {
    const response = await request.post(path, { data });
    expect(response.status(), JSON.stringify(data).slice(0, 80)).toBe(400);
    const body = (await response.json()) as { error: { code: string; details?: Detail[] } };
    expect(body.error.code).toBe("invalid_request");
    return body.error.details ?? [];
}

function expectTranslated(list: Detail[], set: ValidationMessageSet, source: string) {
    expect(list.length, source).toBeGreaterThan(0);
    for (const { field, message } of list) {
        const classified = classifyValidationMessage(message);
        expect(classified, `${source}: ${field} -> ${message}`).not.toBeNull();
        const text = translateValidationMessage(field, message, set);
        expect(text, `${source}: ${field} -> ${message}`).not.toBe(VALIDATION_FALLBACK);
        expect(Object.values(set.fieldFallbacks ?? {}), `${source}: ${field} -> ${message}`).not.toContain(text);
        expect(text).not.toMatch(ENGLISH);
    }
}

const LONG_EMAIL = `${"a".repeat(250)}@example.com`;

test.describe("contrato de mensajes de validación contra el backend real", () => {
    const registerBodies: [string, unknown][] = [
        ["vacío", {}],
        ["campos inválidos y extra", { email: "nope", password: "abc", name: "  ", extra: 1 }],
        ["cadenas vacías", { email: "", password: "", name: "" }],
        ["correo muy largo", { email: LONG_EMAIL, password: "clave1234", name: "Ana" }],
        ["contraseña muy larga", { email: "a@example.com", password: "a1".repeat(40), name: "Ana" }],
        ["bytes, no caracteres", { email: "a@example.com", password: "éé1", name: "Ana" }],
        ["sin letra", { email: "a@example.com", password: "12345678", name: "Ana" }],
        ["sin número", { email: "a@example.com", password: "abcdefgh", name: "Ana" }],
        ["tipos erróneos", { email: 1, password: 2, name: 3 }],
        ["nombre muy largo", { email: "a@example.com", password: "clave1234", name: "n".repeat(101) }],
        ["rol no permitido", { email: "a@example.com", password: "clave1234", name: "Ana", role: "HOUSEHOLD_ADMIN" }],
        ["nulos", { email: null, password: null, name: null }],
    ];

    for (const [name, body] of registerBodies) {
        test(`register: ${name}`, async ({ request }) => {
            expectTranslated(
                await details(request, "/api/v1/auth/register", body),
                REGISTER_MESSAGES,
                `register ${name}`,
            );
        });
    }

    const loginBodies: [string, unknown][] = [
        ["vacío", {}],
        ["cadenas vacías", { email: "", password: "" }],
        ["correo inválido", { email: "nope", password: "x" }],
        ["correo muy largo", { email: LONG_EMAIL, password: "x" }],
        ["contraseña muy larga", { email: "a@example.com", password: "x".repeat(80) }],
        ["tipos erróneos", { email: 1, password: 2 }],
        ["campo extra", { email: "a@example.com", password: "x", remember: true }],
    ];

    for (const [name, body] of loginBodies) {
        test(`login: ${name}`, async ({ request }) => {
            expectTranslated(await details(request, "/api/v1/auth/login", body), LOGIN_MESSAGES, `login ${name}`);
        });
    }

    test("un cuerpo que no es JSON válido no trae details y se resuelve con describeApiError", async ({ request }) => {
        const response = await request.post("/api/v1/auth/login", {
            headers: { "content-type": "application/json" },
            data: "{no es json",
        });
        expect(response.status()).toBe(400);
        const body = (await response.json()) as { error: { details?: unknown[] } };
        expect(body.error.details ?? []).toEqual([]);
    });
});
