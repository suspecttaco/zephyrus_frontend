import { expect, test, type Locator, type Page } from "@playwright/test";
import { goHome, goToProfile, mockUnreadCount, openLogin, signIn } from "./support/access";
import { groupsApi } from "./support/groups";
import { registerViaApi } from "./support/users";

async function loggedIn(page: Page, request: Parameters<typeof registerViaApi>[0]) {
    const user = await registerViaApi(request);
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    return user;
}

const routeAnimation = (page: Page) => page.locator("main > div").evaluate((el) => getComputedStyle(el).animationName);

test.describe("movimiento", () => {
    test("el cambio de ruta anima el contenedor de main con opacity y translateY", async ({ page, request }) => {
        await loggedIn(page, request);
        expect(await routeAnimation(page)).toBe("none");
        await goToProfile(page);
        await expect(page.getByRole("heading", { name: "Perfil", level: 1 })).toBeVisible();
        const usesRouteClass = await page
            .locator("main > div")
            .evaluate((el) => el.classList.contains("zx-route-enter"));
        expect(usesRouteClass).toBe(true);
        expect(await page.locator("main > div").evaluate((el) => getComputedStyle(el).animationName)).toBe(
            "zx-route-in",
        );
        await goHome(page);
    });

    test("con movimiento reducido el cambio de ruta es un fundido sin traslación", async ({ page, request }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await loggedIn(page, request);
        await goToProfile(page);
        expect(await routeAnimation(page)).toBe("zx-fade-in");
        const transform = await page.locator("main > div").evaluate((el) => getComputedStyle(el).transform);
        expect(transform).toBe("none");
    });

    for (const reduced of [false, true]) {
        test(`los estados de la invitación ${reduced ? "solo se funden" : "entran animados"} en la página y en la lista`, async ({
            page,
            request,
        }) => {
            if (reduced) {
                await page.emulateMedia({ reducedMotion: "reduce" });
            }
            const user = await loggedIn(page, request);
            const api = await groupsApi(request, user);
            const group = await api.create("Familia Gómez");
            const animation = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).animationName);
            const rowAnimation = reduced ? "zx-fade-in" : "zx-toast-in";
            await page.goto("/invitacion");
            const state = page.locator("[data-state='entry']");
            await expect(state).toBeVisible();
            expect(await animation(state)).toBe("zx-fade-in");
            await api.invite(group.id);
            await page.goto(`/grupo/${group.id}/ajustes`);
            const row = page.getByRole("list", { name: "Invitaciones pendientes" }).getByRole("listitem");
            await expect(row).toBeVisible();
            expect(await animation(row)).toBe(rowAnimation);
            await page.evaluate(() => {
                const names: string[] = [];
                (window as unknown as { __out: string[] }).__out = names;
                document.addEventListener("animationstart", (event) => {
                    if ((event.target as HTMLElement).matches("li.zx-item-out")) {
                        names.push(event.animationName);
                    }
                });
            });
            await row.getByRole("button", { name: /^Revocar/ }).click();
            await page.getByRole("alertdialog").getByRole("button", { name: "Revocar" }).click();
            // Por selector y no por rol: con el diálogo abierto la fila ya está oculta a los roles.
            await expect
                .poll(() => page.evaluate(() => (window as unknown as { __out: string[] }).__out))
                .toEqual([reduced ? "zx-fade-out" : "zx-surface-out"]);
            await expect(page.locator("zx-pending-invitations li")).toHaveCount(0);
        });
    }

    test("el campo con error vibra una vez y el mensaje aparece con fundido", async ({ page }) => {
        await openLogin(page);
        await page.evaluate(() => {
            const names: string[] = [];
            (window as unknown as { __anim: string[] }).__anim = names;
            document.addEventListener("animationstart", (event) => {
                names.push(`${(event.target as HTMLElement).tagName}:${event.animationName}`);
            });
        });
        await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
        await expect(page.getByText("Escribe tu correo electrónico.")).toBeVisible();
        await expect
            .poll(() => page.evaluate(() => (window as unknown as { __anim: string[] }).__anim))
            .toEqual(expect.arrayContaining(["INPUT:zx-shake", "UL:zx-error-in"]));
        const email = page.getByLabel("Correo electrónico");
        await expect(email).not.toHaveClass(/zx-field-shake/);
        await expect(email).toHaveAttribute("aria-invalid", "true");
    });

    test("con movimiento reducido el campo con error no vibra y el mensaje solo aparece con fundido", async ({
        page,
    }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await openLogin(page);
        await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
        await expect(page.getByText("Escribe tu correo electrónico.")).toBeVisible();
        const email = page.getByLabel("Correo electrónico");
        expect(await email.evaluate((el) => getComputedStyle(el).animationName)).not.toBe("zx-shake");
        const list = page.locator("ul.zx-error-msg").first();
        expect(await list.evaluate((el) => getComputedStyle(el).animationName)).toBe("zx-fade-in");
    });
});
