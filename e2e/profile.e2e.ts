import { expect, test, type Page } from "@playwright/test";
import { goHome, goToProfile, isDesktop, mockUnreadCount, signIn, signOut, storedSession } from "./support/access";
import { EMAIL_CODE_SUBJECT, mailedCode } from "./support/mail";
import { confirmEmail, newUser, registerViaApi, type TestUser } from "./support/users";

async function toProfile(page: Page, request: Parameters<typeof registerViaApi>[0], name?: string): Promise<TestUser> {
    const user = await registerViaApi(request, newUser(name));
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    await goToProfile(page);
    return user;
}

test.describe("perfil", () => {
    test("muestra los datos que entrega /auth/me, el rol y la fecha de alta", async ({ page, request }) => {
        const user = await toProfile(page, request);
        await expect(page.getByRole("heading", { name: "Perfil", level: 1 })).toBeVisible();
        await expect(page.locator("#profile-name")).toHaveText(user.name);
        await expect(page.getByRole("main").getByText(user.email, { exact: true })).toBeVisible();
        await expect(page.getByRole("main").getByText("Miembro", { exact: true })).toBeVisible();
        await expect(page.getByText(/Cuenta creada el\s+\d{1,2}\s+[a-z]{3,4}\.?\s+\d{4}/)).toBeVisible();
        await expect(page.getByLabel("Nombre completo")).toHaveValue(user.name);
        await expect(page.getByLabel("Correo electrónico")).toHaveValue(user.email);
        await expect(page.getByRole("button", { name: "Guardar cambios" })).toHaveAttribute("aria-disabled", "true");
        for (const section of ["Datos personales", "Preferencias", "Recordatorios", "Sesión"]) {
            await expect(page.getByRole("heading", { name: section, level: 2 })).toBeVisible();
        }
        const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
    });

    test("disposición y textos del mockup por ancho, objetivos táctiles y nombre largo sin desborde", async ({
        page,
        request,
    }) => {
        await toProfile(page, request, "N".repeat(100));
        const main = page.getByRole("main");
        const save = main.getByRole("button", { name: "Guardar cambios" });
        const box = async (target: typeof save) => (await target.boundingBox()) ?? { width: 0, height: 0 };
        const height = async (target: typeof save) => Math.round((await box(target)).height);
        if (isDesktop(page)) {
            await expect.poll(() => height(save)).toBe(44);
        }
        await page.setViewportSize({ width: 360, height: 800 });
        await expect(main.getByText("Tu identificador")).toHaveCount(0);
        await expect(main.getByRole("button", { name: "Copiar" })).toHaveCount(0);
        await expect(main.getByText("Alterna entre el tema claro y oscuro de la interfaz.")).toBeVisible();
        for (const target of [save, main.getByRole("button", { name: "Cerrar sesión" })]) {
            await expect.poll(() => height(target)).toBeGreaterThanOrEqual(44);
        }
        const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
    });

    test("editar el nombre avisa «Perfil actualizado.» y actualiza la interfaz sin recargar", async ({
        page,
        request,
    }) => {
        await toProfile(page, request);
        const body: unknown[] = [];
        page.on("request", (req) => {
            if (req.method() === "PATCH") {
                body.push(req.postDataJSON());
            }
        });
        await page.getByLabel("Nombre completo").fill("Ana María Prueba");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(page.getByRole("status").filter({ hasText: "Perfil actualizado." })).toBeVisible();
        await expect(page.locator("#profile-name")).toHaveText("Ana María Prueba");
        if (isDesktop(page)) {
            await expect(page.getByRole("button", { name: "Menú de cuenta de Ana María Prueba" })).toBeVisible();
        }
        expect(body).toEqual([{ name: "Ana María Prueba" }]);
        await expect(page.getByRole("button", { name: "Guardar cambios" })).toHaveAttribute("aria-disabled", "true");
    });

    test("un correo que ya existe muestra el 409 bajo el correo y conserva lo escrito", async ({ page, request }) => {
        const other = await registerViaApi(request, newUser("Otra Persona"));
        const user = await registerViaApi(request);
        await confirmEmail(request, user);
        await mockUnreadCount(page, 0);
        await signIn(page, user);
        await goToProfile(page);
        await page.getByLabel("Correo electrónico").fill(other.email);
        await page.getByLabel("Contraseña actual").fill(user.password);
        await page.getByRole("button", { name: "Continuar" }).click();
        await page.getByLabel("Código de 6 dígitos").fill(await mailedCode(user.email, EMAIL_CODE_SUBJECT));
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        const email = page.getByLabel("Correo electrónico");
        await expect(page.getByText("Ya existe una cuenta con este correo.")).toBeVisible();
        await expect(email).toHaveAttribute("aria-invalid", "true");
        await expect(email).toBeFocused();
        await expect(email).toHaveValue(other.email);
    });

    test("un correo inválido muestra el error del campo en español", async ({ page, request }) => {
        await toProfile(page, request);
        await page.getByLabel("Correo electrónico").fill("nope");
        await page.getByRole("button", { name: "Continuar" }).click();
        await expect(page.getByText("Escribe un correo electrónico válido.")).toBeVisible();
        expect(await page.getByRole("main").innerText()).not.toMatch(/\b(Must be|Required|Invalid)\b/);
    });

    test("campos vacíos no llaman a la API", async ({ page, request }) => {
        await toProfile(page, request);
        let calls = 0;
        page.on("request", (req) => {
            if (req.method() === "PATCH") {
                calls += 1;
            }
        });
        await page.getByLabel("Nombre completo").fill("   ");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(page.getByText("Escribe tu nombre.")).toBeVisible();
        await expect(page.getByLabel("Nombre completo")).toBeFocused();
        expect(calls).toBe(0);
    });

    test("con cambios sin guardar, navegar pide confirmación y Descartar deja salir", async ({ page, request }) => {
        await toProfile(page, request);
        await page.getByLabel("Nombre completo").fill("Otro Nombre");
        await goHome(page);
        const dialog = page.getByRole("alertdialog", { name: "¿Descartar los cambios?" });
        await expect(dialog).toContainText("Los cambios que hiciste en tu perfil no se han guardado.");
        await expect(dialog.getByRole("button", { name: "Seguir editando" })).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(page).toHaveURL("/perfil");
        await expect(page.getByLabel("Nombre completo")).toHaveValue("Otro Nombre");

        await goHome(page);
        await page.getByRole("alertdialog").getByRole("button", { name: "Seguir editando" }).click();
        await expect(page).toHaveURL("/perfil");

        await goHome(page);
        await page.getByRole("alertdialog").getByRole("button", { name: "Descartar" }).click();
        await expect(page).toHaveURL("/");
    });

    test("sin cambios, navegar no pregunta", async ({ page, request }) => {
        await toProfile(page, request);
        await goHome(page);
        await expect(page).toHaveURL("/");
        await expect(page.getByRole("alertdialog")).toHaveCount(0);
    });

    test("«Cerrar sesión» lleva a /acceso con el aviso, borra la sesión y revoca el token", async ({
        page,
        request,
    }) => {
        const user = await toProfile(page, request);
        const token = (await storedSession(page))?.accessToken ?? "";
        const logout = page.waitForResponse((response) => response.url().endsWith("/auth/logout"));
        const revoke = page.waitForResponse((response) => response.url().endsWith("/auth/refresh-token/revoke"));
        await signOut(page, user);
        await expect(page).toHaveURL("/acceso");
        await expect(page.getByRole("status").filter({ hasText: "Cerraste sesión." })).toBeVisible();
        expect(await storedSession(page)).toBeNull();
        expect((await logout).status()).toBe(204);
        expect((await revoke).status()).toBe(204);
        const me = await request.get("/api/v1/auth/me", { headers: { Authorization: `Bearer ${token}` } });
        expect(me.status()).toBe(401);
    });

    test("cerrar sesión con cambios sin guardar no pide confirmación", async ({ page, request }) => {
        const user = await toProfile(page, request);
        await page.getByLabel("Nombre completo").fill("Cambio pendiente");
        await page.getByRole("main").getByRole("button", { name: "Cerrar sesión" }).click();
        await expect(page).toHaveURL("/acceso");
        await expect(page.getByRole("alertdialog")).toHaveCount(0);
        expect(user.name).toBeTruthy();
    });
});
