import { expect, test, type Page } from "@playwright/test";
import { isDesktop, mainNav, mobileNav, openMoreSheet, signIn } from "./support/access";
import { seedBalancesScenario } from "./support/balances";
import { expectTouchTarget } from "./support/geometry";

// Texto del enlace y ruta de llegada, en el orden del detalle de grupo.
const PILLS: [string, string][] = [
    ["Ver gastos del grupo", "/gastos-grupo"],
    ["Ver balances y plan", "/balances"],
    ["Ver deudas del hogar", "/deudas"],
    ["Ver préstamos", "/prestamos"],
    ["Ver inversiones", "/inversiones"],
    ["Ver presupuestos", "/presupuestos"],
    ["Ver listas compartidas", "/listas"],
    ["Ver actividad", "/actividad"],
    ["Ver reportes", "/reportes-hogar"],
];

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function detail(page: Page, request: Parameters<typeof seedBalancesScenario>[0]) {
    const s = await seedBalancesScenario(request, page);
    await signIn(page, s.ana);
    await page.goto(`/grupo/${s.group.id}/ajustes`);
    await expect(page.getByRole("heading", { name: "Familia Gómez", level: 1 })).toBeVisible();
    return s;
}

test.describe("accesos del hogar", () => {
    test("el detalle de grupo trae los ocho enlaces del mockup y «Ver reportes», en orden, sin «Ver categorías» y sin desbordar", async ({
        page,
        request,
    }) => {
        await detail(page, request);
        const pills = isDesktop(page)
            ? page.locator("[data-testid^='view-']")
            : page.getByRole("region", { name: "Secciones del grupo" }).locator("a");
        await expect(pills).toHaveCount(PILLS.length);
        for (const [index, [text]] of PILLS.entries()) {
            await expect(pills.nth(index).locator("span").last()).toHaveText(text);
        }
        if (!isDesktop(page)) {
            for (const pill of await pills.all()) {
                await expectTouchTarget(pill, { axis: "height" });
            }
        }
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("cada enlace del detalle de grupo abre su vista con el hogar de ese grupo", async ({ page, request }) => {
        test.setTimeout(180_000);
        const s = await detail(page, request);
        for (const [text, path] of PILLS) {
            await page.getByRole("link", { name: text, exact: true }).click();
            await expect(page, text).toHaveURL(new RegExp(`${path}$`));
            await expect(page.getByRole("main"), text).toBeVisible();
            await page.goto(`/grupo/${s.group.id}/ajustes`);
            await expect(page.getByRole("heading", { name: "Familia Gómez", level: 1 })).toBeVisible();
        }
    });

    test("Liquidaciones se alcanza desde Balances con «Saldar o ver liquidaciones»", async ({ page, request }) => {
        await detail(page, request);
        await page.getByRole("link", { name: "Ver balances y plan", exact: true }).click();
        await expect(page).toHaveURL("/balances");
        await page.getByTestId("plan-settle-link").click();
        await expect(page).toHaveURL("/liquidaciones");
    });

    test("escritorio: «Hogar» sigue activo al entrar en cada vista del hogar y no hay menús en la barra", async ({
        page,
        request,
    }) => {
        test.skip(!isDesktop(page), "solo escritorio");
        test.slow();
        const s = await detail(page, request);
        const hogar = mainNav(page).getByRole("link", { name: "Hogar", exact: true });
        await expect(hogar).toHaveAttribute("aria-current", "page");
        await expect(page.locator("[data-menu-trigger]")).toHaveCount(0);
        await expect(page.getByRole("menu")).toHaveCount(0);
        for (const [text] of PILLS) {
            await page.getByRole("link", { name: text, exact: true }).click();
            await expect(hogar, text).toHaveAttribute("aria-current", "page");
            await page.goto(`/grupo/${s.group.id}/ajustes`);
        }
    });

    test("móvil: los dos reportes están en la hoja «Más», «Categorías» ya no, y Hogar de la barra abre el grupo", async ({
        page,
        request,
    }) => {
        test.skip(isDesktop(page), "solo móvil");
        await detail(page, request);
        const sheet = await openMoreSheet(page);
        await expect(sheet.getByRole("link", { name: "Mis reportes", exact: true })).toBeVisible();
        await expect(sheet.getByRole("link", { name: "Reportes del hogar", exact: true })).toBeVisible();
        await expect(sheet.getByRole("link", { name: "Categorías", exact: true })).toHaveCount(0);
        await page.keyboard.press("Escape");
        await mobileNav(page).getByRole("link", { name: "Hogar", exact: true }).click();
        await expect(page).toHaveURL("/grupo");
    });
});
