import { expect, test, type Locator, type Page } from "@playwright/test";
import { fillLogin, goToProfile, greeting, mockUnreadCount, signOut } from "./support/access";
import { newGoogleAccount, signInWithGoogle, type GoogleAccount } from "./support/google";
import { DELETE_CODE_SUBJECT, EMAIL_CODE_SUBJECT, PASSWORD_CODE_SUBJECT, mailedCode } from "./support/mail";
import { TEST_PASSWORD, uniqueEmail } from "./support/users";

const CODE_LABEL = "Código de 6 dígitos";
const UNAVAILABLE =
    "Ahora no podemos enviar correos y, sin código, no podemos confirmar que eres tú. Inténtalo más tarde.";

async function googleProfile(page: Page, account: GoogleAccount = newGoogleAccount()): Promise<GoogleAccount> {
    await mockUnreadCount(page, 0);
    await signInWithGoogle(page, account);
    await expect(greeting(page, account)).toBeVisible();
    await goToProfile(page);
    return account;
}

const securityLink = (page: Page, name: string) =>
    page.getByRole("region", { name: "Seguridad" }).getByRole("link", { name });

async function openCreate(page: Page): Promise<Locator> {
    await securityLink(page, "Crear contraseña").click();
    return page.getByRole("dialog", { name: "Crear contraseña" });
}

test.describe("cuenta sin contraseña", () => {
    test("crea la contraseña con el código, el perfil cambia sin recargar y ya entra con correo", async ({ page }) => {
        const account = await googleProfile(page);
        const dialog = await openCreate(page);
        await expect(dialog).toContainText(
            "Además de Google, podrás entrar con tu correo. Se cerrarán tus otras sesiones.",
        );
        await expect(dialog.getByLabel("Contraseña actual")).toHaveCount(0);
        await expect(dialog.getByText("¿No recuerdas la actual?")).toHaveCount(0);
        await expect(dialog.getByLabel("Contraseña nueva")).toBeFocused();
        await expect
            .poll(() =>
                page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
            )
            .toBeLessThanOrEqual(0);
        await dialog.getByLabel("Contraseña nueva").fill(TEST_PASSWORD);
        await dialog.getByRole("button", { name: "Continuar" }).click();
        await dialog.getByLabel(CODE_LABEL).fill(await mailedCode(account.email, PASSWORD_CODE_SUBJECT));
        await dialog.getByRole("button", { name: "Crear contraseña" }).click();
        await expect(page.getByText("Contraseña creada.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(securityLink(page, "Cambiar contraseña")).toBeFocused();

        await signOut(page, account);
        await expect(page).toHaveURL("/acceso");
        await fillLogin(page, account.email, TEST_PASSWORD);
        await page.getByRole("button", { name: "Entrar a Zaldeo" }).click();
        await expect(greeting(page, account)).toBeVisible();
    });

    test("cambia el correo solo con el código", async ({ page }) => {
        const account = await googleProfile(page);
        const next = uniqueEmail();
        await page.getByLabel("Correo electrónico").fill(next);
        await expect(page.getByLabel("Contraseña actual")).toHaveCount(0);
        await page.getByRole("button", { name: "Continuar" }).click();
        await page.getByLabel(CODE_LABEL).fill(await mailedCode(account.email, EMAIL_CODE_SUBJECT));
        const patch = page.waitForRequest((sent) => sent.method() === "PATCH");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        expect(Object.keys((await patch).postDataJSON() as object).sort()).toEqual(["code", "email"]);
        await expect(page.getByTestId("profile-email")).toHaveText(next);
    });

    test("elimina la cuenta solo con el código y la confirmación", async ({ page }) => {
        const account = await googleProfile(page);
        await page.getByRole("link", { name: "Eliminar cuenta" }).click();
        await expect(page.getByText("Tu nombre, correo, preferencias y el vínculo con Google.")).toBeVisible();
        await expect(page.getByLabel("Contraseña actual")).toHaveCount(0);
        await page.getByRole("button", { name: "Continuar" }).click();
        await page.getByLabel(CODE_LABEL).fill(await mailedCode(account.email, DELETE_CODE_SUBJECT));
        await page.getByTestId("delete-submit").click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar mi cuenta" }).click();
        await expect(page).toHaveURL("/acceso/cuenta-eliminada");
    });

    test("sin correo confirmado muestra el aviso con reenvío", async ({ page }) => {
        await googleProfile(page, newGoogleAccount("example.com"));
        const dialog = await openCreate(page);
        const warning = dialog.getByTestId("email-not-verified");
        await expect(warning).toContainText("primero confirma tu correo");
        await expect(warning.getByRole("button")).toBeVisible();
    });

    test("sin envío de correo las tres acciones quedan deshabilitadas y no piden nada", async ({ page }) => {
        await page.route("**/api/v1/auth/methods", async (route) => {
            const response = await route.fetch();
            await route.fulfill({ response, json: { ...((await response.json()) as object), codeRequired: false } });
        });
        const sent: string[] = [];
        page.on("request", (request) => {
            if (/\/auth\/(change-code|password|account-deletion)$/.test(request.url()) && request.method() === "POST") {
                sent.push(request.url());
            }
        });
        await googleProfile(page);

        const dialog = await openCreate(page);
        await expect(dialog).toContainText(UNAVAILABLE);
        await expect(dialog.getByTestId("submit")).toHaveAttribute("aria-disabled", "true");
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);

        await page.getByLabel("Correo electrónico").fill(uniqueEmail());
        await expect(page.getByText(UNAVAILABLE)).toBeVisible();
        await expect(page.getByRole("button", { name: "Continuar" })).toHaveAttribute("aria-disabled", "true");

        await page.goto("/perfil/eliminar-cuenta");
        await expect(page.getByText(UNAVAILABLE)).toBeVisible();
        await expect(page.getByTestId("delete-submit")).toHaveAttribute("aria-disabled", "true");
        expect(sent).toEqual([]);
    });
});
