import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from "@playwright/test";
import { fillLogin, isDesktop, navLink, openLogin, signIn } from "./support/access";
import { grantSystemAdmin, unusedDate } from "./support/postgres";
import { confirmEmail, loginViaApi, newUser, registerViaApi, type TestUser } from "./support/users";

const LOCKED = "No se puede cambiar después de publicar por primera vez";

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const cards = (page: Page) => page.getByTestId("news-card");
const cardWith = (page: Page, text: string) => cards(page).filter({ hasText: text });
const editor = (page: Page) => page.getByRole("dialog", { name: /^(Nueva|Editar) novedad$/ });
const confirmation = (page: Page, name: string) =>
    page.getByRole("dialog", { name }).or(page.getByRole("alertdialog", { name }));

async function administrator(page: Page, request: APIRequestContext): Promise<TestUser> {
    const user = await registerViaApi(request, newUser("Admin Novedades"));
    await confirmEmail(request, user);
    grantSystemAdmin(user.email);
    await signIn(page, user);
    return user;
}

async function openNews(page: Page): Promise<void> {
    await (await navLink(page, "Administración")).click();
    await page.getByRole("tab", { name: "Novedades" }).click();
    await expect(page).toHaveURL("/administracion/novedades");
    await expect(page.getByRole("heading", { level: 2, name: "Novedades" })).toBeVisible();
}

async function write(page: Page, date: string, text: string, options: { announce?: boolean } = {}): Promise<void> {
    await page.getByRole("button", { name: "Nueva novedad" }).click();
    const dialog = editor(page);
    await dialog.getByLabel("Fecha").fill(date);
    await dialog.getByLabel("Texto").fill(text);
    if (options.announce === false) {
        await dialog.getByText("Avisar a los usuarios").click();
    }
    await dialog.getByRole("button", { name: "Guardar borrador" }).click();
}

async function answerConfirmation(page: Page, title: string, action: string): Promise<void> {
    const dialog = confirmation(page, title);
    await dialog.getByRole("button", { name: action, exact: true }).click();
    await expect(dialog).toHaveCount(0);
}

async function act(page: Page, card: Locator, action: "Publicar" | "Retirar" | "Borrar", title: string) {
    await card.getByRole("button", { name: new RegExp(`^${action} novedad del `) }).click();
    await answerConfirmation(page, title, action);
}

// Una persona en su propio navegador; el aviso puede salir antes de que termine de pintarse el inicio.
async function visit(browser: Browser, user: TestUser): Promise<Page> {
    const context = await browser.newContext();
    const page = await context.newPage();
    await openLogin(page, "", {});
    const pending = page.waitForResponse("**/api/v1/novedades/pendientes");
    await fillLogin(page, user.email, user.password);
    await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
    await pending;
    return page;
}

const historyOf = (page: Page) => page.getByRole("list", { name: "Historial de novedades" });

test("del borrador a retirarlo: quien tiene cuenta lo ve una vez (R11-R15)", async ({
    page,
    request,
    browser,
}, testInfo) => {
    const reader = await registerViaApi(request, newUser("Rita Lectora"));
    await administrator(page, request);
    await openNews(page);
    const date = unusedDate();
    const mark = `${testInfo.project.name}-${date}-${String(Date.now())}`;

    await write(page, date, `Cambio ${mark}\n- una viñeta`);
    await expect(editor(page)).toHaveCount(0);
    await expect(page.getByText("Borrador guardado.")).toBeVisible();
    const card = cardWith(page, mark);
    await expect(card.getByTestId("status-badge")).toContainText("Borrador");
    await expect(card.getByTestId("first-published")).toHaveCount(0);
    await expect(card.locator("zx-release-note-body li")).toHaveText(["una viñeta"]);

    await write(page, date, "Otra para la misma fecha");
    await expect(
        editor(page).getByText("Ya hay una novedad con esa fecha. Añade el texto a esa entrada."),
    ).toBeVisible();
    await expect(editor(page).getByLabel("Texto")).toHaveValue("Otra para la misma fecha");
    await page.goBack();
    await answerConfirmation(page, "¿Descartar los cambios?", "Descartar");
    await expect(editor(page)).toHaveCount(0);
    await expect(page).toHaveURL("/administracion/novedades");

    await card.getByRole("button", { name: /^Editar novedad del / }).click();
    await editor(page).getByLabel("Texto").fill(`Cambio ${mark} corregido\n- una viñeta`);
    await editor(page).getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(editor(page)).toHaveCount(0);
    await expect(card).toContainText("corregido");

    await act(page, card, "Publicar", "¿Publicar la novedad?");
    await expect(card.getByTestId("status-badge")).toContainText("Publicada");
    await expect(card.getByTestId("first-published")).toContainText("Publicada por primera vez:");
    await expect(card.getByRole("button", { name: /^Borrar novedad/ })).toHaveCount(0);

    await card.getByRole("button", { name: /^Editar novedad del / }).click();
    await expect(editor(page).getByRole("checkbox", { name: "Avisar a los usuarios" })).toBeDisabled();
    await expect(editor(page).getByText(LOCKED)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(editor(page)).toHaveCount(0);

    const readerPage = await visit(browser, reader);
    const notice = readerPage.getByRole("dialog", { name: "Novedades" });
    await expect(notice).toContainText(mark);
    const seen = readerPage.waitForResponse("**/api/v1/novedades/vista");
    await notice.getByRole("link", { name: "Ver todas las novedades" }).click();
    expect((await seen).status()).toBe(204);
    await expect(readerPage).toHaveURL("/novedades");
    await expect(historyOf(readerPage)).toContainText(mark);

    const token = await loginViaApi(request, reader);
    await expect
        .poll(async () => {
            const response = await request.get("/api/v1/notificaciones", {
                headers: { Authorization: `Bearer ${token}` },
            });
            const { data } = (await response.json()) as { data: { type: string; amountInCents: number | null }[] };
            return data.filter((item) => item.type === "RELEASE_NOTE").map((item) => item.amountInCents);
        })
        .toContain(null);

    await act(page, card, "Retirar", "¿Retirar la novedad?");
    await expect(card.getByTestId("status-badge")).toContainText("Borrador");
    const reloaded = readerPage.waitForResponse("**/api/v1/novedades?*");
    await readerPage.reload();
    await reloaded;
    await expect(readerPage.getByRole("heading", { level: 1, name: "Novedades" })).toBeVisible();
    await expect(readerPage.getByText(mark)).toHaveCount(0);
    await expect(readerPage.getByRole("dialog")).toHaveCount(0);
    await readerPage.context().close();

    await act(page, card, "Borrar", "¿Borrar el borrador?");
    await expect(page.getByText("Borrador borrado.")).toBeVisible();
    await expect(cardWith(page, mark)).toHaveCount(0);
});

test("sin aviso no interrumpe y solo aparece en el historial (R12, R14)", async ({
    page,
    request,
    browser,
}, testInfo) => {
    const member = await registerViaApi(request, newUser("Marco Miembro"));
    await administrator(page, request);
    await openNews(page);
    const date = unusedDate();
    const mark = `silenciosa-${testInfo.project.name}-${date}-${String(Date.now())}`;

    await write(page, date, mark, { announce: false });
    const card = cardWith(page, mark);
    await expect(card.getByTestId("silent-badge")).toContainText("Sin aviso");
    await card.getByRole("button", { name: /^Publicar novedad del / }).click();
    await expect(confirmation(page, "¿Publicar la novedad?")).toContainText(
        "Aparecerá solo en el historial, sin aviso.",
    );
    await answerConfirmation(page, "¿Publicar la novedad?", "Publicar");
    await expect(card.getByTestId("status-badge")).toContainText("Publicada");

    const memberPage = await visit(browser, member);
    await memberPage.waitForTimeout(500);
    await expect(memberPage.getByRole("dialog")).toHaveCount(0);
    await memberPage.goto("/novedades");
    await expect(historyOf(memberPage)).toContainText(mark);
    await memberPage.context().close();

    await act(page, card, "Retirar", "¿Retirar la novedad?");
    await act(page, card, "Borrar", "¿Borrar el borrador?");
    await expect(cardWith(page, mark)).toHaveCount(0);
});

test("filtro y orden viven en la URL y las cinco pestañas no desbordan a 320 px (R10, R11, R19)", async ({
    page,
    request,
}, testInfo) => {
    await administrator(page, request);
    await openNews(page);
    const date = unusedDate();
    const mark = `filtro-${testInfo.project.name}-${date}-${String(Date.now())}`;
    await write(page, date, mark);
    await expect(cardWith(page, mark)).toBeVisible();

    const filter = page.getByTestId("status-filter");
    await filter.getByRole("button", { name: "Borradores" }).click();
    await expect(page).toHaveURL("/administracion/novedades?estado=DRAFT");
    await page.getByTestId("order-toggle").click();
    await expect(page).toHaveURL("/administracion/novedades?estado=DRAFT&orden=antiguas");
    await page.reload();
    await expect(filter.getByRole("button", { name: "Borradores" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("order-toggle")).toContainText("Más antiguas");

    if (!isDesktop(page)) {
        await page.setViewportSize({ width: 320, height: 700 });
    }
    await page.goto("/administracion/novedades");
    await expect(cardWith(page, mark)).toBeVisible();
    await expect(page.getByRole("tab")).toHaveText(["Usuarios", "Bitácora", "Comentarios", "Soporte", "Novedades"]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expect(page.getByRole("tab", { name: "Novedades" })).toBeInViewport({ ratio: 1 });
    await act(page, cardWith(page, mark), "Borrar", "¿Borrar el borrador?");
    await expect(cardWith(page, mark)).toHaveCount(0);
});
