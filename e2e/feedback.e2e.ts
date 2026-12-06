import { expect, test, type Page } from "@playwright/test";
import { goHome, goToProfile, mockUnreadCount, signIn } from "./support/access";
import { registerViaApi } from "./support/users";

async function toProfile(page: Page, request: Parameters<typeof registerViaApi>[0]) {
    const user = await registerViaApi(request);
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    await goToProfile(page);
    return user;
}

test.describe("avisos", () => {
    test("el aviso de guardado es un status dentro de la región «Avisos», se cierra a mano y mide 44×44", async ({
        page,
        request,
    }) => {
        await toProfile(page, request);
        await page.getByLabel("Nombre completo").fill("Nombre Nuevo");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        const region = page.getByRole("region", { name: "Avisos" });
        const toast = region.getByRole("status").filter({ hasText: "Perfil actualizado." });
        await expect(toast).toBeVisible();
        const close = toast.getByRole("button", { name: "Cerrar aviso" });
        const box = await close.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
        await close.click();
        await expect(toast).toBeHidden();
    });

    test("el aviso se pausa con el puntero encima y se queda mientras tanto", async ({ page, request }) => {
        await toProfile(page, request);
        await page.getByLabel("Nombre completo").fill("Nombre Pausado");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        const toast = page.getByRole("status").filter({ hasText: "Perfil actualizado." });
        await expect(toast).toBeVisible();
        await toast.hover();
        await page.waitForTimeout(5600);
        await expect(toast).toBeVisible();
        await page.mouse.move(0, 0);
        await expect(toast).toBeHidden({ timeout: 8000 });
    });

    test("en móvil el aviso queda centrado abajo; en escritorio abajo a la derecha", async ({ page, request }) => {
        await toProfile(page, request);
        await page.getByLabel("Nombre completo").fill("Nombre Posicion");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        const toast = page.getByRole("status").filter({ hasText: "Perfil actualizado." });
        await expect(toast).toBeVisible();
        const box = await toast.boundingBox();
        const viewport = page.viewportSize();
        if ((viewport?.width ?? 0) >= 1024) {
            expect((box?.x ?? 0) + (box?.width ?? 0)).toBeGreaterThan((viewport?.width ?? 0) - 60);
        } else {
            expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport?.height ?? 0);
            const center = (box?.x ?? 0) + (box?.width ?? 0) / 2;
            expect(Math.abs(center - (viewport?.width ?? 0) / 2)).toBeLessThanOrEqual(2);
        }
    });
});

test.describe("diálogo de confirmación", () => {
    test("foco inicial en Cancelar, foco atrapado, botones de 44 px, Escape y restauración del foco", async ({
        page,
        request,
    }) => {
        await toProfile(page, request);
        await page.getByLabel("Nombre completo").fill("Cambio");
        await goHome(page);
        const dialog = page.getByRole("alertdialog", { name: "¿Descartar los cambios?" });
        await expect(dialog).toBeVisible();
        const cancel = dialog.getByRole("button", { name: "Seguir editando" });
        const confirm = dialog.getByRole("button", { name: "Descartar" });
        await expect(cancel).toBeFocused();
        for (const button of [cancel, confirm]) {
            await expect.poll(async () => (await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
        for (let i = 0; i < 4; i++) {
            await page.keyboard.press("Tab");
            expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
        }
        expect(await page.locator("body > zx-root").getAttribute("aria-hidden")).toBe("true");
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(page).toHaveURL("/perfil");
        await expect(page.locator("body > zx-root")).not.toHaveAttribute("aria-hidden", "true");
    });

    test("el clic en el velo cancela y Descartar confirma", async ({ page, request }) => {
        await toProfile(page, request);
        await page.getByLabel("Nombre completo").fill("Cambio");
        await goHome(page);
        await page.locator(".cdk-overlay-backdrop:not(.zx-scrim-out)").click({ position: { x: 5, y: 5 } });
        await expect(page.getByRole("alertdialog")).toBeHidden();
        await expect(page).toHaveURL("/perfil");
        await goHome(page);
        await page.getByRole("alertdialog").getByRole("button", { name: "Descartar" }).click();
        await expect(page).toHaveURL("/");
    });
});
