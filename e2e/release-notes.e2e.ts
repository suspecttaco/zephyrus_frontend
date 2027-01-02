import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { goToNav, isDesktop, mockUnreadCount, openMoreSheet, signIn } from "./support/access";
import { registerViaApi, type TestUser } from "./support/users";

const THROUGH = "2026-12-25T18:00:00.000Z";
const LONG_WORD = "x".repeat(120);
const NOTES = [
    {
        date: "2026-12-25",
        text: `Novedad de navidad <b>sin formato</b>\n- una viñeta\n- otra ${LONG_WORD}`,
    },
    { date: "2026-12-22", text: "Novedad anterior" },
];

interface Seen {
    through: string;
    status: number;
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const notice = (page: Page) => page.getByRole("dialog", { name: "Novedades" });

test.beforeEach(async ({ page }) => {
    await page.setViewportSize(isDesktop(page) ? { width: 1280, height: 800 } : { width: 390, height: 844 });
});

async function loggedIn(page: Page, request: APIRequestContext): Promise<TestUser> {
    const user = await registerViaApi(request);
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    return user;
}

// El backend en memoria no permite publicar novedades sin un administrador del sistema: se simula la lista y la marca sigue yendo al backend real.
async function mockPending(page: Page, before?: () => Promise<void>) {
    const seen: Seen[] = [];
    const calls = { pending: 0 };
    await page.route("**/api/v1/novedades/pendientes", async (route) => {
        calls.pending += 1;
        await before?.();
        await route.fulfill({
            json: seen.length === 0 ? { data: NOTES, through: THROUGH } : { data: [], through: null },
        });
    });
    await page.route("**/api/v1/novedades/vista", async (route) => {
        const response = await route.fetch();
        seen.push({
            through: (route.request().postDataJSON() as { through: string }).through,
            status: response.status(),
        });
        await route.fulfill({ response });
    });
    return { seen, calls };
}

async function mockHistory(page: Page, pages = 1): Promise<void> {
    await page.route("**/api/v1/novedades?*", async (route) => {
        const current = Number(new URL(route.request().url()).searchParams.get("page"));
        const data = current === 1 ? NOTES : [{ date: "2026-11-30", text: "Novedad de la segunda página" }];
        await route.fulfill({ json: { data, page: current, limit: 20, total: 21, totalPages: pages } });
    });
}

test("sin nada publicado no sale aviso y el historial real está vacío (R1, R7, R9)", async ({ page, request }) => {
    const pending = page.waitForResponse("**/api/v1/novedades/pendientes");
    await loggedIn(page, request);
    expect((await pending).status()).toBe(200);
    await goToNav(page, "Novedades");
    await expect(page).toHaveURL("/novedades");
    await expect(page.getByRole("heading", { level: 1, name: "Novedades" })).toBeVisible();
    await expect(page.getByText("Todavía no hay novedades")).toBeVisible();
    await expect(page.getByText("Aquí aparecerán los cambios de la app.")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("el aviso sale una vez, como texto y sin desbordar, y «Entendido» marca hasta lo recibido (R2, R3, R4)", async ({
    page,
    request,
}) => {
    await loggedIn(page, request);
    const { seen, calls } = await mockPending(page);
    await page.goto("/cuentas");
    const dialog = notice(page);
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL("/cuentas(modal:aviso)");
    await expect(dialog.getByRole("heading", { level: 3 })).toHaveText(["25 dic 2026", "22 dic 2026"]);
    await expect(dialog.getByText("Novedad de navidad <b>sin formato</b>")).toBeVisible();
    await expect(dialog.locator("zx-release-note-body li")).toHaveCount(2);
    await expect(dialog.getByRole("link", { name: "Ver todas las novedades" })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(seen).toEqual([]);

    await page.setViewportSize({ width: 320, height: 700 });
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);

    await dialog.getByRole("button", { name: "Entendido" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL("/cuentas");
    await expect.poll(() => seen).toEqual([{ through: THROUGH, status: 204 }]);

    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect.poll(() => calls.pending).toBe(2);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(seen).toHaveLength(1);
});

for (const way of ["la X", "Escape", "el fondo", "Atrás"] as const) {
    test(`cerrar el aviso con ${way} también marca (R4)`, async ({ page, request }) => {
        await loggedIn(page, request);
        const { seen } = await mockPending(page);
        await page.goto("/movimientos?vista=plazos");
        const dialog = notice(page);
        await expect(dialog).toBeVisible();
        if (way === "la X") {
            await dialog.getByRole("button", { name: "Cerrar modal" }).click();
        } else if (way === "Escape") {
            await page.keyboard.press("Escape");
        } else if (way === "el fondo") {
            await page.locator(".cdk-overlay-backdrop").click({ position: { x: 5, y: 5 } });
        } else {
            await page.goBack();
        }
        await expect(dialog).toHaveCount(0);
        await expect(page).toHaveURL("/movimientos?vista=plazos");
        await expect.poll(() => seen).toEqual([{ through: THROUGH, status: 204 }]);
    });
}

test("«Ver todas las novedades» marca y abre el historial, paginado y sin desbordar (R2, R7, R8)", async ({
    page,
    request,
}) => {
    await loggedIn(page, request);
    const { seen } = await mockPending(page);
    await mockHistory(page, 2);
    await page.goto("/");
    await notice(page).getByRole("link", { name: "Ver todas las novedades" }).click();
    await expect(page).toHaveURL("/novedades");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => seen).toHaveLength(1);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 2 })).toHaveText(["25 dic 2026", "22 dic 2026"]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await main.getByTestId("pager-next").click();
    await expect(page).toHaveURL("/novedades?pagina=2");
    await expect(main.getByText("Novedad de la segunda página")).toBeVisible();
    await expect(main.getByRole("heading", { level: 1 })).toBeFocused();
});

test("la entrada «Novedades» marca la vista actual en el menú (R7)", async ({ page, request }) => {
    await loggedIn(page, request);
    await page.goto("/novedades");
    if (isDesktop(page)) {
        await page.getByRole("button", { name: /^Menú de cuenta de / }).click();
        const menu = page.getByRole("dialog", { name: "Menú de cuenta" });
        await expect(menu.getByRole("link", { name: "Novedades" })).toHaveAttribute("aria-current", "page");
    } else {
        const sheet = await openMoreSheet(page);
        await expect(sheet.getByRole("link", { name: "Novedades" })).toHaveAttribute("aria-current", "page");
    }
});

test("con otro modal en la dirección el aviso espera a otra entrada (R5)", async ({ page, request }) => {
    await loggedIn(page, request);
    const { seen, calls } = await mockPending(page);
    const answered = page.waitForResponse("**/api/v1/novedades/pendientes");
    await page.goto("/cuentas(modal:comentario)");
    await answered;
    const comment = page.getByRole("dialog", { name: "Enviar comentario" });
    await expect(comment).toBeVisible();
    await page.waitForTimeout(500);
    await expect(notice(page)).toHaveCount(0);
    await expect(page).toHaveURL("/cuentas(modal:comentario)");
    expect(seen).toEqual([]);
    expect(calls.pending).toBe(1);
});

test("con un menú o una hoja abiertos cuando llega la respuesta no se abre encima (R5)", async ({ page, request }) => {
    await loggedIn(page, request);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
        release = resolve;
    });
    const { seen } = await mockPending(page, () => gate);
    await page.goto("/cuentas");
    let open;
    if (isDesktop(page)) {
        await page.getByRole("button", { name: /^Menú de cuenta de / }).click();
        open = page.getByRole("dialog", { name: "Menú de cuenta" });
    } else {
        open = await openMoreSheet(page);
    }
    await expect(open).toBeVisible();
    const answered = page.waitForResponse("**/api/v1/novedades/pendientes");
    release();
    await answered;
    await page.waitForTimeout(500);
    await expect(open).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
    await expect(page).toHaveURL("/cuentas");
    expect(seen).toEqual([]);
});

const NOTICE_MESSAGE = "Hay novedades en la app. Toca para verlas.";

// Las notificaciones de novedades las crea el backend al publicar, que aquí no es posible: se simulan.
const releaseNotice = (id: string) => ({
    id: `99999999-9999-4999-8999-${id}`,
    type: "RELEASE_NOTE",
    message: NOTICE_MESSAGE,
    settlementId: null,
    groupId: null,
    actorUserId: null,
    accountId: null,
    cutOffDate: null,
    dueDate: null,
    householdDebtId: null,
    recurringPaymentId: null,
    personalDebtId: null,
    amountInCents: null,
    read: false,
    readAt: null,
    createdAt: "2026-12-25T18:00:00.000Z",
});

async function mockInbox(page: Page) {
    const inbox = { unread: 0, data: [] as ReturnType<typeof releaseNotice>[], marked: [] as string[] };
    await page.route("**/api/v1/notificaciones/no-leidas", async (route) => {
        await route.fulfill({ json: { unreadCount: inbox.unread } });
    });
    await page.route(/\/api\/v1\/notificaciones\?/, async (route) => {
        await route.fulfill({
            json: { data: inbox.data, page: 1, limit: 20, total: inbox.data.length, totalPages: 1 },
        });
    });
    await page.route("**/api/v1/notificaciones/*/leida", async (route) => {
        const id = new URL(route.request().url()).pathname.split("/").at(-2) ?? "";
        inbox.marked.push(id);
        await route.fulfill({ json: { ...releaseNotice("000000000001"), id, read: true } });
    });
    return inbox;
}

test("la notificación de novedades lleva al historial, cierra la bandeja y se marca (R20, R21)", async ({
    page,
    request,
}) => {
    await loggedIn(page, request);
    const inbox = await mockInbox(page);
    await mockHistory(page);
    inbox.unread = 1;
    inbox.data = [releaseNotice("000000000001")];
    await page.goto("/cuentas");
    await page.getByRole("button", { name: /^Notificaciones/ }).click();
    const tray = page.getByRole("dialog", { name: "Notificaciones" });
    const row = tray.getByTestId("notification");
    await expect(row).toContainText("Novedades");
    await expect(row).toContainText(NOTICE_MESSAGE);
    await expect(row).not.toContainText("$");
    await expect(row.locator(".material-symbols-outlined").first()).toHaveText("campaign");
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    await tray.getByRole("link", { name: "Abrir: Novedades" }).click();
    await expect(page).toHaveURL("/novedades");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => inbox.marked).toEqual([inbox.data[0]?.id]);
});

test("con el aviso abierto la notificación de novedades cuenta pero no sale toast; cerrado, sí (R24, R25)", async ({
    page,
    request,
}) => {
    await page.clock.install();
    await loggedIn(page, request);
    const inbox = await mockInbox(page);
    const { seen } = await mockPending(page);
    const bell = page.locator("header button[aria-label^='Notificaciones']").filter({ visible: true });
    const toast = page.getByRole("status").filter({ hasText: NOTICE_MESSAGE });

    const first = page.waitForResponse("**/api/v1/notificaciones/no-leidas");
    await page.goto("/cuentas");
    await first;
    await expect(notice(page)).toBeVisible();

    inbox.unread = 1;
    inbox.data = [releaseNotice("000000000001")];
    const listed = page.waitForResponse(/\/api\/v1\/notificaciones\?/);
    await page.clock.fastForward(61_000);
    await listed;
    await expect(bell).toHaveAttribute("aria-label", "Notificaciones, 1 sin leer");
    await expect(toast).toHaveCount(0);

    await notice(page).getByRole("button", { name: "Entendido" }).click();
    await expect(notice(page)).toHaveCount(0);
    await expect.poll(() => seen).toHaveLength(1);
    expect(inbox.marked).toEqual([]);

    inbox.unread = 2;
    inbox.data = [releaseNotice("000000000002"), releaseNotice("000000000001")];
    await page.clock.fastForward(61_000);
    await expect(toast.first()).toBeVisible();
});
