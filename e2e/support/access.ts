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

export const REMEMBER_LABEL = "Mantener sesión iniciada en este equipo";

export async function signIn(page: Page, user: TestUser, options: { remember?: boolean } = {}): Promise<void> {
    await openLogin(page);
    await fillLogin(page, user.email, user.password);
    if (options.remember) {
        await page.getByLabel(REMEMBER_LABEL).check();
    }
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

export const DESKTOP_MIN_WIDTH = 1024;

export function isDesktop(page: Page): boolean {
    return (page.viewportSize()?.width ?? 0) >= DESKTOP_MIN_WIDTH;
}

export async function openUserMenu(page: Page, user: TestUser): Promise<void> {
    const trigger = page.getByRole("button", { name: `Menú de cuenta de ${user.name}` });
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
}

export async function goToProfile(page: Page): Promise<void> {
    if (isDesktop(page)) {
        await page.locator("zx-user-block button").click();
        await page.getByRole("dialog", { name: "Menú de cuenta" }).getByRole("link", { name: "Perfil" }).click();
    } else {
        await page.getByRole("button", { name: "Abrir menú de navegación" }).click();
        await page
            .getByRole("dialog", { name: "Menú de navegación" })
            .getByRole("link", { name: /^Perfil de / })
            .click();
    }
    await expect(page).toHaveURL("/perfil");
}

export async function goHome(page: Page): Promise<void> {
    if (!isDesktop(page)) {
        await page.getByRole("button", { name: "Abrir menú de navegación" }).click();
        await page.getByRole("dialog", { name: "Menú de navegación" }).getByRole("link", { name: "Inicio" }).click();
        return;
    }
    await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Inicio" }).click();
}

export async function signOut(page: Page, user: TestUser): Promise<void> {
    if (isDesktop(page)) {
        await openUserMenu(page, user);
        await page
            .getByRole("dialog", { name: "Menú de cuenta" })
            .getByRole("button", { name: "Cerrar sesión" })
            .click();
    } else {
        await goToProfile(page);
        await page.getByRole("button", { name: "Cerrar sesión" }).click();
    }
}

export async function openBell(page: Page): Promise<void> {
    await page.getByRole("button", { name: /^Notificaciones/ }).click();
}

export async function mockUnreadCount(page: Page, unreadCount: number): Promise<void> {
    await page.route("**/api/v1/notificaciones/unread-count", async (route) => {
        await route.fulfill({ json: { unreadCount } });
    });
}

export async function goToAccounts(page: Page): Promise<void> {
    if (isDesktop(page)) {
        await page
            .getByRole("navigation", { name: "Navegación principal" })
            .getByRole("link", { name: "Cuentas" })
            .click();
    } else {
        await page.getByRole("button", { name: "Abrir menú de navegación" }).click();
        await page.getByRole("dialog", { name: "Menú de navegación" }).getByRole("link", { name: "Cuentas" }).click();
    }
    await expect(page).toHaveURL("/cuentas");
}
