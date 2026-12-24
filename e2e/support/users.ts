import { randomBytes } from "node:crypto";
import type { APIRequestContext } from "@playwright/test";
import { VERIFY_SUBJECT, mailedLink } from "./mail";

export const TEST_PASSWORD = "clave-de-prueba-1";

export interface TestUser {
    name: string;
    email: string;
    password: string;
}

export function uniqueEmail(): string {
    return `e2e-${String(Date.now())}-${randomBytes(4).toString("hex")}@example.com`;
}

export function newUser(name = "Ana Prueba"): TestUser {
    return { name, email: uniqueEmail(), password: TEST_PASSWORD };
}

export async function registerViaApi(request: APIRequestContext, user = newUser()): Promise<TestUser> {
    const response = await request.post("/api/v1/auth/register", {
        data: { name: user.name, email: user.email, password: user.password },
    });
    if (response.status() !== 201) {
        throw new Error(`No se pudo preparar la cuenta de prueba: HTTP ${String(response.status())}`);
    }
    return user;
}

export async function loginViaApi(request: APIRequestContext, user: TestUser): Promise<string> {
    const response = await request.post("/api/v1/auth/login", { data: { email: user.email, password: user.password } });
    if (response.status() !== 200) {
        throw new Error(`No se pudo iniciar sesión de prueba: HTTP ${String(response.status())}`);
    }
    return ((await response.json()) as { accessToken: string }).accessToken;
}

// El alta de miembros por correo exige la cuenta confirmada.
export async function confirmEmail(request: APIRequestContext, user: TestUser): Promise<void> {
    const link = await mailedLink(user.email, VERIFY_SUBJECT);
    const token = link.slice(link.indexOf("#token=") + "#token=".length);
    const response = await request.post("/api/v1/auth/email-verification/confirm", { data: { token } });
    if (!response.ok()) {
        throw new Error(`No se pudo confirmar el correo: HTTP ${String(response.status())}`);
    }
}
