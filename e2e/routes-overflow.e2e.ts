import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { registerViaApi } from "./support/users";

const ROUTES = [
    "/",
    "/cuentas",
    "/movimientos",
    "/movimientos?vista=plazos",
    "/cortes",
    "/pagos-recurrentes",
    "/grupo",
    "/gastos-grupo",
    "/balances",
    "/liquidaciones",
    "/deudas",
    "/listas",
    "/contactos",
    "/prestamos",
    "/inversiones",
    "/presupuestos",
    "/reportes",
    "/reportes?vista=balance",
    "/reportes?vista=distribucion",
    "/reportes-hogar",
    "/actividad",
    "/novedades",
    "/perfil",
    "/perfil/eliminar-cuenta",
    "/administracion",
    "/invitacion",
    "/no-existe",
];

const WIDTHS = [360, 412, 1280];

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Plus Jakarta Sans, Fraunces y JetBrains Mono son más anchas que las anteriores: ninguna vista debe desbordar ni cortar una cifra.
test.describe("recorrido de rutas con las fuentes nuevas", () => {
    test("ninguna ruta desborda ni corta cifras a 360, 412 y 1280 px (semilla mínima) y ninguna cae en 404", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name !== "desktop", "Cada ancho se fija con setViewportSize en un solo proyecto");
        test.setTimeout(240_000);
        const user = await registerViaApi(request);
        await mockUnreadCount(page, 120);
        await signIn(page, user);
        const problems: string[] = [];
        for (const width of WIDTHS) {
            await page.setViewportSize({ width, height: 900 });
            for (const url of ROUTES) {
                await page.goto(url);
                await expect(page.getByRole("main")).toBeVisible();
                await page.waitForTimeout(150);
                const extra = await overflow(page);
                if (extra > 0) {
                    problems.push(`${url} @${String(width)}: desborde ${String(extra)} px`);
                }
                const clipped = await page.evaluate(() =>
                    [...document.querySelectorAll<HTMLElement>("main .font-mono")]
                        .filter(
                            (el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== "visible",
                        )
                        .map((el) => el.textContent.trim())
                        .slice(0, 3),
                );
                if (clipped.length > 0) {
                    problems.push(`${url} @${String(width)}: cifras cortadas ${clipped.join(", ")}`);
                }
                const notFound = await page.getByRole("heading", { name: "No encontramos esta página" }).count();
                if ((url === "/no-existe") !== notFound > 0) {
                    problems.push(`${url} @${String(width)}: 404 inesperada o ausente`);
                }
            }
        }
        expect(problems).toEqual([]);
    });
});
