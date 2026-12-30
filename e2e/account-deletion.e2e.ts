import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { goToProfile, isDesktop, mockUnreadCount, signIn } from "./support/access";
import { categoryIds, expensesApi } from "./support/expenses";
import { expectTouchTarget } from "./support/geometry";
import { groupsApi, idOf } from "./support/groups";
import { DELETE_CODE_SUBJECT, mailedCode } from "./support/mail";
import { confirmEmail, newUser, registerViaApi, type TestUser } from "./support/users";

const PAGE = "/perfil/eliminar-cuenta";
const GONE = "Usuario eliminado";

async function confirmed(request: APIRequestContext, name?: string): Promise<TestUser> {
    const user = await registerViaApi(request, newUser(name));
    await confirmEmail(request, user);
    return user;
}

async function openDeletion(page: Page): Promise<Locator> {
    await goToProfile(page);
    await page.getByRole("main").getByRole("link", { name: "Eliminar cuenta" }).click();
    await expect(page).toHaveURL(PAGE);
    return page.getByRole("main");
}

async function askForCode(main: Locator, user: TestUser): Promise<void> {
    await main.getByLabel("Contraseña actual").fill(user.password);
    await main.getByRole("button", { name: "Continuar" }).click();
    await main.getByLabel("Código de 6 dígitos").fill(await mailedCode(user.email, DELETE_CODE_SUBJECT));
}

async function deleteNow(page: Page, main: Locator, user: TestUser): Promise<void> {
    await askForCode(main, user);
    await main.getByRole("button", { name: "Eliminar mi cuenta" }).click();
    await page
        .getByRole("alertdialog", { name: "¿Eliminar tu cuenta?" })
        .getByRole("button", { name: "Eliminar mi cuenta" })
        .click();
    await expect(page).toHaveURL("/acceso/cuenta-eliminada");
}

async function expectNoOverflow(page: Page): Promise<void> {
    await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
        .toBeLessThanOrEqual(0);
}

function deletionPosts(page: Page): { count: () => number } {
    let total = 0;
    page.on("request", (sent) => {
        if (sent.method() === "POST" && new URL(sent.url()).pathname === "/api/v1/auth/account-deletion") {
            total += 1;
        }
    });
    return { count: () => total };
}

test.describe("eliminar la cuenta propia", () => {
    test("cancelar no envía; confirmar cierra la sesión en todas las pestañas y libera el correo", async ({
        page,
        context,
        request,
    }) => {
        const user = await confirmed(request);
        await page.addInitScript(() => {
            localStorage.setItem("zx.theme", "light");
        });
        const socket = page.waitForEvent("websocket");
        await signIn(page, user, { remember: true });
        await socket;
        const other = await context.newPage();
        await other.goto("/perfil");
        await expect(other.getByRole("main").getByText(user.email).first()).toBeVisible();

        const posts = deletionPosts(page);
        await goToProfile(page);
        const name = page.getByRole("main").getByLabel("Nombre completo");
        await name.fill("Otro nombre");
        await page.getByRole("main").getByRole("link", { name: "Eliminar cuenta" }).click();
        const discard = page.getByRole("alertdialog", { name: "¿Descartar los cambios?" });
        await discard.getByRole("button", { name: "Seguir editando" }).click();
        await expect(page).toHaveURL("/perfil");
        await name.fill(user.name);
        const main = await openDeletion(page);
        await expect(main.getByRole("heading", { name: "Se borra" })).toBeVisible();
        await expect(main.getByText("Los comentarios que enviaste.")).toBeVisible();
        await expect(main.getByRole("heading", { name: "Se conserva para los demás" })).toBeVisible();
        await expect(main.getByTestId("nothing-pending")).toBeVisible();
        await askForCode(main, user);
        const submit = main.getByRole("button", { name: "Eliminar mi cuenta" });
        if (!isDesktop(page)) {
            await expectTouchTarget(submit);
            await expectTouchTarget(main.getByRole("link", { name: "Volver al Perfil" }));
        }
        await main.getByLabel("Código de 6 dígitos").press("Enter");
        const dialog = page.getByRole("alertdialog", { name: "¿Eliminar tu cuenta?" });
        await expect(dialog).toContainText("No se puede deshacer.");
        await dialog.getByRole("button", { name: "Cancelar" }).click();
        await expect(dialog).toHaveCount(0);
        await expect(submit).toBeFocused();
        await expect(main.getByLabel("Contraseña actual")).toHaveValue(user.password);
        expect(posts.count()).toBe(0);

        await submit.click();
        await dialog.getByRole("button", { name: "Eliminar mi cuenta" }).click();
        await expect(page).toHaveURL("/acceso/cuenta-eliminada");
        const title = page.getByRole("heading", { name: "Tu cuenta se eliminó" });
        await expect(title).toBeFocused();
        await expect(page.getByText("será una cuenta nueva")).toBeVisible();
        await expect(page.getByText("Tu sesión terminó")).toHaveCount(0);
        expect(posts.count()).toBe(1);
        await expect(other).toHaveURL("/acceso");
        await expect(other.getByText("Tu sesión terminó")).toHaveCount(0);
        const stored = await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);
        expect(stored.filter((key) => /^zx\.(session|refresh-hint|prefs|tz-prompt|household)/.test(key))).toEqual([]);
        expect(await page.evaluate(() => localStorage.getItem("zx.theme"))).toBe("light");
        await expectNoOverflow(page);

        await page.reload();
        await expect(title).toBeVisible();
        await page.goBack();
        await expect(page).toHaveURL(/\/acceso/);
        await expect(page.getByText(user.email)).toHaveCount(0);

        await page.goto("/acceso/cuenta-eliminada");
        await page.getByRole("link", { name: "Ir al inicio" }).click();
        await expect(page).toHaveURL("/acceso");
        const login = await request.post("/api/v1/auth/login", {
            data: { email: user.email, password: user.password },
        });
        expect(login.status()).toBe(401);
        await registerViaApi(request, user);
    });

    test("único administrador de un hogar: lo resuelve, borra, y los demás ven «Usuario eliminado»", async ({
        page,
        request,
        browser,
    }, info) => {
        test.setTimeout(90_000);
        const leaving = await confirmed(request, "Zoe Saliente");
        const staying = await confirmed(request, "Beto Queda");
        const api = await groupsApi(request, leaving);
        const group = await api.create("Casa compartida");
        const stayingId = await idOf(request, staying);
        await api.addMember(group.id, staying);
        const categories = await categoryIds(request, leaving);
        const expenses = await expensesApi(request, leaving);
        const expense = await expenses.create({
            groupId: group.id,
            categoryId: categories["Alimentos"] ?? "",
            description: "Despensa previa",
            amountInCents: 10_000,
            participants: [await idOf(request, leaving), stayingId],
        });

        await mockUnreadCount(page, 0);
        await signIn(page, leaving);
        let main = await openDeletion(page);
        await expect(main).toContainText(
            "Antes de eliminar tu cuenta, nombra a otra persona como administradora de estos hogares. No sirve una cuenta de solo lectura.",
        );
        await expect(main.getByTestId("pending-household")).toContainText("Te deben $50.00");
        await expect(main).toContainText("Después de borrar tu cuenta ya no podrás cerrarlo tú.");
        await expect(main.getByLabel("Contraseña actual")).toHaveCount(0);
        const manage = main.getByRole("link", { name: "Administrar miembros de Casa compartida" });
        if (!isDesktop(page)) {
            await expectTouchTarget(manage);
        }
        await expectNoOverflow(page);
        await manage.click();
        await expect(page).toHaveURL(`/grupo/${group.id}/ajustes`);
        await page.getByRole("combobox", { name: "Rol de Beto Queda" }).selectOption("GROUP_ADMIN");
        await expect(page.getByText("Ahora Beto Queda es Administrador del hogar.")).toBeVisible();

        main = await openDeletion(page);
        await expect(main.getByRole("heading", { name: "Antes de continuar" })).toHaveCount(0);
        await deleteNow(page, main, leaving);

        const other = await browser.newContext(info.project.use);
        const view = await other.newPage();
        await mockUnreadCount(view, 0);
        await signIn(view, staying);
        await view.goto(`/grupo/${group.id}/ajustes`);
        const row = view.getByRole("article", { name: GONE });
        await expect(row).toBeVisible();
        await expect(row).not.toContainText("@");
        await expect(row).not.toContainText("null");
        await expect(row.getByRole("combobox")).toHaveCount(0);

        for (const [url, line] of [
            ["/gastos-grupo", `Pagó ${GONE}`],
            ["/balances", GONE],
        ] as const) {
            await view.goto(url);
            await expect(view.getByRole("main")).toContainText(line);
            await expect(view.getByRole("main")).not.toContainText("null");
        }

        await view.goto("/gastos-grupo/nuevo");
        const create = view.getByRole("dialog");
        await expect(create.getByTestId("split-row")).toHaveCount(1);
        await expect(create.getByTestId("split-row")).not.toContainText(GONE);

        await view.goto(`/gastos-grupo/${expense.id}/editar`);
        const edit = view.getByRole("dialog", { name: "Editar gasto compartido" });
        await expect(edit.getByTestId("split-row")).toHaveCount(2);
        await expect(edit.getByRole("checkbox", { name: GONE })).toBeChecked();
        await other.close();
    });

    for (const theme of ["light", "dark"] as const) {
        test(`la página y la despedida caben sin desbordar en ${theme} y sin movimiento`, async ({ page, request }) => {
            await page.emulateMedia({ reducedMotion: "reduce" });
            await page.addInitScript((value) => {
                localStorage.setItem("zx.theme", value);
            }, theme);
            const user = await confirmed(request);
            await mockUnreadCount(page, 0);
            await signIn(page, user);
            const main = await openDeletion(page);
            await expect(main.getByLabel("Contraseña actual")).toBeVisible();
            expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(theme);
            await expectNoOverflow(page);
            await deleteNow(page, main, user);
            await expectNoOverflow(page);
            if (!isDesktop(page)) {
                await expectTouchTarget(page.getByRole("link", { name: "Ir al inicio" }));
            }
        });
    }
});
