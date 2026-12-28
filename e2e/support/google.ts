import { randomBytes } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";
import { hideVerifyBanner } from "./access";
import { TEST_PASSWORD, type TestUser } from "./users";

export interface GoogleAccount extends TestUser {
    sub: string;
    verified: boolean;
}

// Solo Gmail (o un dominio de Workspace) deja el correo confirmado; con otro dominio queda pendiente.
export function newGoogleAccount(domain = "gmail.com"): GoogleAccount {
    const id = `${String(Date.now())}${randomBytes(4).toString("hex")}`;
    return {
        name: "Gala Prueba",
        email: `e2e${id}@${domain}`,
        password: TEST_PASSWORD,
        sub: `sub-${id}`,
        verified: true,
    };
}

// En «Crear cuenta» el botón dice «Registrarse».
export const googleButton = (page: Page): Locator =>
    page.getByRole("button", { name: /^(Continuar|Registrarse) con Google$/ });

export async function answerGoogle(
    page: Page,
    account: GoogleAccount,
    decision: "Continuar" | "Cancelar" = "Continuar",
): Promise<void> {
    await expect(page.getByRole("heading", { name: "Google de pruebas" })).toBeVisible();
    await page.getByLabel("Correo", { exact: true }).fill(account.email);
    await page.getByLabel("Nombre").fill(account.name);
    await page.getByLabel("Identificador (sub)").fill(account.sub);
    await page.getByLabel("Correo verificado").setChecked(account.verified);
    await page.getByRole("button", { name: decision }).click();
}

export async function continueWithGoogle(
    page: Page,
    account: GoogleAccount,
    decision: "Continuar" | "Cancelar" = "Continuar",
): Promise<void> {
    await googleButton(page).click();
    await answerGoogle(page, account, decision);
}

export async function signInWithGoogle(page: Page, account: GoogleAccount, query = ""): Promise<void> {
    await hideVerifyBanner(page);
    await page.goto(`/acceso${query}`);
    await continueWithGoogle(page, account);
}
