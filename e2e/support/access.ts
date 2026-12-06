import { expect, type Page } from "@playwright/test";
import type { TestUser } from "./users";

export const SESSION_KEY = "zx.session";

export async function openLogin(page: Page, query = ""): Promise<void> {
    await page.goto(`/acceso${query}`);
    await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toHaveAttribute("aria-selected", "true");
}

export async function openRegister(page: Page): Promise<void> {
    await page.goto("/acceso?modo=registro");
    await expect(page.getByRole("tab", { name: "Crear cuenta" })).toHaveAttribute("aria-selected", "true");
}

export async function fillLogin(page: Page, email: string, password: string): Promise<void> {
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByLabel("Contraseña", { exact: true }).fill(password);
}

export async function fillRegister(page: Page, user: TestUser): Promise<void> {
    await page.getByLabel("Nombre completo").fill(user.name);
    await page.getByLabel("Correo electrónico").fill(user.email);
    await page.getByLabel("Contraseña", { exact: true }).fill(user.password);
}

export async function signIn(page: Page, user: TestUser): Promise<void> {
    await openLogin(page);
    await fillLogin(page, user.email, user.password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByRole("heading", { name: `Hola, ${user.name}` })).toBeVisible();
}

export function storedSession(page: Page): Promise<{ accessToken: string; expiresAt: number } | null> {
    return page.evaluate((key) => {
        const raw = sessionStorage.getItem(key);
        return raw ? (JSON.parse(raw) as { accessToken: string; expiresAt: number }) : null;
    }, SESSION_KEY);
}

export function trackConsole(page: Page): string[] {
    const messages: string[] = [];
    page.on("console", (message) => messages.push(message.text()));
    page.on("pageerror", (error) => messages.push(error.message));
    return messages;
}
