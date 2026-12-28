import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { goToProfile, isDesktop, mockUnreadCount, signIn } from "./support/access";
import { expectTouchTarget } from "./support/geometry";
import { EMAIL_CODE_SUBJECT, PASSWORD_CODE_SUBJECT, mailedCode } from "./support/mail";
import { confirmEmail, registerViaApi, uniqueEmail, type TestUser } from "./support/users";

const NEW_PASSWORD = "otra-clave-2";
const CODE_LABEL = "Código de 6 dígitos";

async function openDialog(page: Page): Promise<Locator> {
    await goToProfile(page);
    await page.getByRole("link", { name: "Cambiar contraseña" }).click();
    return page.getByRole("dialog", { name: "Cambiar contraseña" });
}

async function signedIn(page: Page, request: APIRequestContext, confirmed = true): Promise<TestUser> {
    const user = await registerViaApi(request);
    if (confirmed) {
        await confirmEmail(request, user);
    }
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    return user;
}

async function fillPasswords(dialog: Locator, user: TestUser): Promise<void> {
    await dialog.getByLabel("Contraseña actual").fill(user.password);
    await dialog.getByLabel("Contraseña nueva").fill(NEW_PASSWORD);
}

async function expectNoOverflow(page: Page): Promise<void> {
    await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
        .toBeLessThanOrEqual(0);
}

function codeRequests(page: Page): string[] {
    const seen: string[] = [];
    page.on("request", (sent) => {
        if (new URL(sent.url()).pathname === "/api/v1/auth/change-code") {
            seen.push(sent.method());
        }
    });
    return seen;
}

test.describe("código para cambiar la cuenta", () => {
    test("un código erróneo marca el campo y lo deja seleccionado; con el del correo se cambia", async ({
        page,
        request,
    }) => {
        const user = await signedIn(page, request);
        const dialog = await openDialog(page);
        await fillPasswords(dialog, user);
        await dialog.getByRole("button", { name: "Continuar" }).click();
        const code = dialog.getByLabel(CODE_LABEL);
        await expect(code).toBeFocused();
        await expect(dialog).toContainText(`Te enviamos un código a ${user.email}. Vale 10 minutos`);
        const sent = await mailedCode(user.email, PASSWORD_CODE_SUBJECT);
        const wrong = sent === "000000" ? "111111" : "000000";
        await code.fill(wrong);
        await dialog.getByRole("button", { name: "Cambiar contraseña" }).click();
        await expect(dialog.getByText("El código no es correcto o ya venció.")).toBeVisible();
        await expect(code).toBeFocused();
        expect(await code.evaluate((input: HTMLInputElement) => [input.selectionStart, input.selectionEnd])).toEqual([
            0, 6,
        ]);
        await code.pressSequentially(`${sent.slice(0, 3)} ${sent.slice(3)}`);
        await expect(code).toHaveValue(sent);
        await dialog.getByRole("button", { name: "Cambiar contraseña" }).click();
        await expect(page.getByText("Contraseña actualizada.")).toBeVisible();
    });

    test("el reenvío queda bloqueado con cuenta atrás que sobrevive a recargar y no se pide otro código", async ({
        page,
        request,
    }) => {
        const user = await signedIn(page, request);
        const requests = codeRequests(page);
        const dialog = await openDialog(page);
        await fillPasswords(dialog, user);
        await dialog.getByRole("button", { name: "Continuar" }).click();
        await expect(dialog.getByTestId("resend-code")).toHaveAttribute("aria-disabled", "true");
        await expect(dialog.getByTestId("code-clock")).toHaveText(/^00:[0-5]\d$|^01:00$/);

        await page.reload();
        await expect(dialog.getByLabel(CODE_LABEL)).toHaveCount(0);
        await fillPasswords(dialog, user);
        await dialog.getByRole("button", { name: "Continuar" }).click();
        await expect(dialog.getByLabel(CODE_LABEL)).toBeFocused();
        await expect(dialog.getByTestId("resend-code")).toHaveAttribute("aria-disabled", "true");
        await expect(dialog.getByTestId("code-clock")).toBeVisible();
        expect(requests).toEqual(["POST"]);
        expect(await page.evaluate(() => JSON.stringify(Object.values(sessionStorage)))).not.toContain(user.password);
    });

    test("sin confirmar: aviso, «Enviar correo», confirmar con el enlace y completar sin recargar", async ({
        page,
        request,
    }) => {
        const user = await signedIn(page, request, false);
        const dialog = await openDialog(page);
        const notice = dialog.getByTestId("email-not-verified");
        await expect(notice).toContainText(`Para cambiar la contraseña, primero confirma tu correo ${user.email}.`);
        await expect(notice).toContainText("Si el correo está mal escrito, pide ayuda al administrador del sistema.");
        await fillPasswords(dialog, user);
        const rejected = page.waitForResponse("**/api/v1/auth/change-code");
        await dialog.getByRole("button", { name: "Continuar" }).click();
        expect((await rejected).status()).toBe(422);
        await expect(dialog.getByLabel(CODE_LABEL)).toHaveCount(0);
        await notice.getByRole("button", { name: "Enviar correo" }).click();
        await expect(notice).toContainText("Vuelve a intentarlo en");

        await confirmEmail(request, user);
        await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        // Por debajo de los 4 s en que el nodo se retiraría aunque la salida no llegara a ejecutarse.
        await expect(notice).toHaveCount(0, { timeout: 2_000 });
        await dialog.getByRole("button", { name: "Continuar" }).click();
        await dialog.getByLabel(CODE_LABEL).fill(await mailedCode(user.email, PASSWORD_CODE_SUBJECT));
        await dialog.getByRole("button", { name: "Cambiar contraseña" }).click();
        await expect(page.getByText("Contraseña actualizada.")).toBeVisible();
    });

    test("con movimiento, contraseña y código se retiran enseguida al volver al correo y al guardar", async ({
        page,
        request,
    }) => {
        const user = await signedIn(page, request);
        await goToProfile(page);
        const main = page.getByRole("main");
        const email = main.getByLabel("Correo electrónico");
        const password = main.getByLabel("Contraseña actual");
        const code = main.getByLabel(CODE_LABEL);
        const next = uniqueEmail();
        const askCode = async () => {
            await email.fill(next);
            await password.fill(user.password);
            await main.getByRole("button", { name: "Continuar" }).click();
            await expect(code).toBeFocused();
        };

        await askCode();
        await email.fill(user.email);
        await expect(code).toHaveCount(0, { timeout: 1_000 });
        await expect(password).toHaveCount(0, { timeout: 1_000 });

        await askCode();
        await code.fill(await mailedCode(user.email, EMAIL_CODE_SUBJECT));
        await main.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(page.getByText("Perfil actualizado.")).toBeVisible();
        await expect(code).toHaveCount(0, { timeout: 1_000 });
        await expect(password).toHaveCount(0, { timeout: 1_000 });
    });

    for (const theme of ["light", "dark"] as const) {
        test(`el paso del código cabe en el modal y en el perfil en ${theme} y sin movimiento`, async ({
            page,
            request,
        }) => {
            await page.emulateMedia({ reducedMotion: "reduce" });
            await page.addInitScript((value) => {
                localStorage.setItem("zx.theme", value);
            }, theme);
            const user = await signedIn(page, request);
            await goToProfile(page);
            const main = page.getByRole("main");
            await main.getByLabel("Correo electrónico").fill(uniqueEmail());
            await main.getByLabel("Contraseña actual").fill(user.password);
            await main.getByRole("button", { name: "Continuar" }).click();
            await expect(main.getByLabel(CODE_LABEL)).toBeFocused();
            await expectNoOverflow(page);
            if (!isDesktop(page)) {
                await expectTouchTarget(main.getByLabel(CODE_LABEL), { axis: "height" });
                await expectTouchTarget(main.getByTestId("resend-code"), { axis: "height" });
            }
            await main.getByLabel("Correo electrónico").fill(user.email);
            await expect(main.getByLabel(CODE_LABEL)).toHaveCount(0);
            await expect(main.getByLabel("Contraseña actual")).toHaveCount(0);

            const dialog = await openDialog(page);
            await fillPasswords(dialog, user);
            await dialog.getByRole("button", { name: "Continuar" }).click();
            await expect(dialog.getByLabel(CODE_LABEL)).toBeFocused();
            await expectNoOverflow(page);
            const frame = dialog.locator("zx-modal-frame");
            expect(await frame.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
            if (!isDesktop(page)) {
                await expectTouchTarget(dialog.getByLabel(CODE_LABEL), { axis: "height" });
                await expectTouchTarget(dialog.getByTestId("resend-code"), { axis: "height" });
            }
            if (theme === "dark") {
                await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
            }
        });
    }
});
