import { expect, test, type Page } from "@playwright/test";
import { expectNavCurrent, goToNav, selectHousehold, signIn } from "./support/access";
import { balancesViaApi } from "./support/balances";
import { contrast } from "./support/contrast";
import { expectTouchTarget } from "./support/geometry";
import {
    balanceOf,
    contributeViaApi,
    createInvestmentViaApi,
    createLoanViaApi,
    cutResponseOnce,
    getInvestmentRawViaApi,
    getInvestmentViaApi,
    getLoanRawViaApi,
    getLoanViaApi,
    liquidateViaApi,
    listContributionsViaApi,
    listInvestmentsViaApi,
    listLoansRawViaApi,
    listLoansViaApi,
    listPaymentsViaApi,
    listReturnsViaApi,
    payViaApi,
    rawPost,
    returnViaApi,
    seed25Loans,
    seedLoansScenario,
    trackWrites,
    type LoansScenario,
} from "./support/loans";
import { newUser, registerViaApi, type TestUser } from "./support/users";
import { idOf } from "./support/groups";

const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const dialogOf = (page: Page) => page.getByRole("dialog").or(page.getByRole("alertdialog"));
const rows = (page: Page) => page.getByTestId("loan-link");
const cards = (page: Page) => page.getByTestId("investment-link");
const form = (page: Page) => page.getByRole("dialog");
// En escritorio los chips, el paginador y las pestañas calcan el mockup; en móvil todo mide 44 px.
const desktopMin = (project: string, minimum: number) => (project === "mobile" ? {} : { minimum });
const NEW_LOAN = /\/prestamos\(modal:prestamo\/nuevo\)$/;
const NEW_INVESTMENT = /\/inversiones\(modal:inversion\/nueva\)$/;
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });

async function open(page: Page, user: TestUser, url: string) {
    await signIn(page, user);
    await page.goto(url);
}

function recordAnimations(page: Page) {
    return page.addInitScript(() => {
        const names: string[] = [];
        (window as unknown as { __anim: string[] }).__anim = names;
        document.addEventListener("animationstart", (event) => {
            names.push(event.animationName);
        });
    });
}

const animations = (page: Page) => page.evaluate(() => (window as unknown as { __anim: string[] }).__anim);

async function scenario(page: Page, request: Parameters<typeof seedLoansScenario>[0]): Promise<LoansScenario> {
    return seedLoansScenario(request, page);
}

const anaLoan = (s: LoansScenario, amountInCents = 300_000, description = "Seguro auto") =>
    createLoanViaApi(s.request, s.ana, {
        groupId: s.group.id,
        lenderId: s.ana.id,
        borrowerId: s.luis.id,
        amountInCents,
        description,
    });

const peerLoan = (s: LoansScenario, amountInCents = 300_000, description = "Entre miembros") =>
    createLoanViaApi(s.request, s.luis, {
        groupId: s.group.id,
        lenderId: s.luis.id,
        borrowerId: s.mariana.id,
        amountInCents,
        description,
    });

async function fillLoanForm(page: Page, lender: string, borrower: string, amount: string, description: string) {
    await page.getByLabel("Quién presta").selectOption(lender);
    await page.getByLabel("Quién recibe").selectOption(borrower);
    await page.getByLabel("Monto", { exact: true }).fill(amount);
    await page.getByLabel("Descripción").fill(description);
}

async function created(page: Page) {
    await expect(form(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/prestamos$/);
    await expect(toast(page, "Préstamo registrado.").first()).toBeVisible();
}

async function registered(page: Page) {
    await expect(form(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/inversiones$/);
    await expect(toast(page, "Inversión registrada.").first()).toBeVisible();
}

test.describe("E1 menú y marco", () => {
    test("R1: el menú lleva a /prestamos y /inversiones con aria-current, la pestaña conserva el hogar y los ids inválidos no piden nada", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await signIn(page, s.luis);
        await goToNav(page, "Préstamos");
        await expect(page).toHaveURL("/prestamos");
        await expectNavCurrent(page, "Préstamos");
        await expect(page.getByRole("heading", { name: "Préstamos", level: 1 })).toBeVisible();
        await expect(page).toHaveTitle("Préstamos · Zaldeo");
        await expect(page.getByTestId("loans-kicker")).toHaveText("Hogar · Familia Gómez");
        await tab(page, "Inversiones").click();
        await expect(page).toHaveURL("/inversiones");
        await expect(page).toHaveTitle("Inversiones · Zaldeo");
        await expect(page.getByRole("heading", { name: "Inversiones", level: 1 })).toBeVisible();
        await expect(page.getByTestId("investments-kicker")).toHaveText("Hogar · Familia Gómez");
        await expectNavCurrent(page, "Inversiones");
        await tab(page, "Inversiones").focus();
        await page.keyboard.press("ArrowLeft");
        await expect(page).toHaveURL("/prestamos");
        await expect(tab(page, "Préstamos")).toBeFocused();
        await page.keyboard.press("ArrowRight");
        await expect(page).toHaveURL("/inversiones");
        await expect(tab(page, "Inversiones")).toBeFocused();
        const asked: string[] = [];
        page.on("request", (req) => asked.push(new URL(req.url()).pathname));
        await page.goto("/prestamos/abc");
        await expect(page.getByText("No encontramos este préstamo")).toBeVisible();
        await page.goto("/inversiones/abc");
        await expect(page.getByText("No encontramos esta inversión")).toBeVisible();
        expect(asked.filter((path) => /\/api\/v1\/(prestamos|inversiones)\/abc/.test(path))).toEqual([]);
        await page.goto("/prestamos?estado=zzz&pagina=-3");
        await expect(page).toHaveURL(/\/prestamos$/);
        await page.goto("/inversiones?hogar=basura");
        await expect(page).toHaveURL(/\/inversiones$/);
        await expect(page.getByTestId("investments-kicker")).toHaveText("Hogar · Familia Gómez");
    });
});

test.describe("E2 y E12 lista y alta de préstamos", () => {
    test("R2, R3: la fila muestra prestamista, prestatario y descripción, insignia con icono, saldo igual al monto y barra en 0", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const created = await anaLoan(s);
        expect(created.status).toBe(201);
        const requests: string[] = [];
        page.on("request", (req) => requests.push(req.url()));
        await open(page, s.luis, "/prestamos");
        await expect(rows(page)).toHaveCount(1);
        await expect(page.getByTestId("loan-title")).toHaveText(`${s.ana.name} → Tú · Seguro auto`);
        await expect(page.getByTestId("status-badge").first()).toContainText("Activo");
        await expect(page.getByTestId("loan-remaining")).toContainText("$3,000.00");
        await expect(page.getByTestId("loan-initial")).toContainText("$3,000.00");
        await expect(page.getByRole("progressbar").first()).toHaveAttribute("aria-valuenow", "0");
        await expect(rows(page).first()).toHaveAttribute("href", `/prestamos/${created.id}`);
        expect(requests.some((url) => /\/prestamos\?.*order=desc/.test(url) && url.includes("limit=20"))).toBe(true);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("R2: un hogar sin préstamos muestra el vacío y la lectora ve la nota de solo lectura sin el botón de alta", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await open(page, s.rea, "/prestamos");
        await expect(page.getByText("Todavía no hay préstamos en este hogar")).toBeVisible();
        await expect(page.getByTestId("read-only-note")).toContainText("Tu rol en este hogar es de solo lectura");
        await expect(page.getByRole("link", { name: "Registrar préstamo" })).toHaveCount(0);
    });

    test("R2: un error del listado muestra «Reintentar» que repite solo GET /prestamos y «Actualizar» pide de nuevo", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await anaLoan(s);
        let fail = true;
        await page.route("**/api/v1/prestamos?*", async (route) => {
            if (fail) {
                fail = false;
                await route.fulfill({ status: 500, json: { error: { code: "internal_server_error", message: "x" } } });
                return;
            }
            await route.continue();
        });
        await open(page, s.luis, "/prestamos");
        await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
        const paths: string[] = [];
        page.on("request", (req) => {
            const { pathname } = new URL(req.url());
            // La consulta de topes de la primera carga puede llegar tarde.
            if (pathname.startsWith("/api/") && !pathname.endsWith("/limites")) {
                paths.push(`${req.method()} ${pathname}`);
            }
        });
        await page.getByRole("button", { name: "Reintentar" }).click();
        await expect(rows(page)).toHaveCount(1);
        expect(paths).toEqual(["GET /api/v1/prestamos"]);
        paths.length = 0;
        await page.getByTestId("refresh").click();
        await expect.poll(() => paths.length).toBeGreaterThan(0);
        await page.waitForTimeout(500);
        expect(paths).toEqual(["GET /api/v1/prestamos"]);
    });

    test("R3, R20: 25 préstamos paginan 20 + 5, los filtros viajan en la petición y «Pagados» solo lista los pagados", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await seed25Loans(request, s.ana, { groupId: s.group.id, lenderId: s.ana.id, borrowerId: s.luis.id });
        const paidId = (await peerLoan(s, 5000, "Ya pagado")).id;
        expect((await payViaApi(request, s.mariana, paidId, 5000)).status).toBe(201);
        const urls: string[] = [];
        page.on("request", (req) => urls.push(req.url()));
        await open(page, s.ana, "/prestamos");
        await expect(rows(page)).toHaveCount(20);
        await page
            .getByRole("button", { name: /Siguiente|2/ })
            .first()
            .click();
        await expect(page).toHaveURL(/pagina=2/);
        await expect(rows(page)).toHaveCount(5);
        expect(
            urls.some((url) => url.includes("page=2") && url.includes("order=desc") && url.includes("estado=ACTIVE")),
        ).toBe(true);
        await page.getByRole("button", { name: "Pagados", exact: true }).click();
        await expect(page).toHaveURL(/estado=pagados/);
        await expect(rows(page)).toHaveCount(1);
        await expect(page.getByTestId("loan-title")).toContainText("Ya pagado");
        await expect(page.getByTestId("status-badge").first()).toContainText("Pagado");
        await page.getByRole("button", { name: "Todos", exact: true }).first().click();
        await page.getByRole("button", { name: "Los que presté", exact: true }).click();
        await expect(page).toHaveURL(/participacion=preste/);
        await expect.poll(() => urls.some((url) => url.includes(`lenderId=${s.ana.id}`))).toBe(true);
        await page.goto("/prestamos?estado=todos&participacion=me-prestaron");
        await expect(rows(page)).toHaveCount(0);
        await expect.poll(() => urls.some((url) => url.includes(`borrowerId=${s.ana.id}`))).toBe(true);
    });

    test("R4: la administradora ve dos selectores y registra Luis → Mariana con aviso, redirección y toast", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await open(page, s.ana, "/prestamos");
        await page.getByRole("link", { name: "Registrar préstamo" }).first().click();
        await expect(page).toHaveURL(NEW_LOAN);
        await expect(form(page).getByRole("heading", { name: "Registrar préstamo" })).toBeVisible();
        await expect(form(page).getByText("Hogar: Familia Gómez")).toBeVisible();
        await expect(page.getByTestId("loan-notice")).toContainText("no mueve dinero de tus cuentas");
        await expect(page.getByLabel("Quién presta").locator("option", { hasText: "(Tú)" })).toHaveCount(1);
        await fillLoanForm(page, s.luis.id, s.mariana.id, "100.00", "Cena");
        await page.getByTestId("submit").click();
        await created(page);
        await expect(rows(page)).toHaveCount(1);
        await expect(page.getByRole("link", { name: "Ver préstamo" })).toBeVisible();
        const list = await listLoansViaApi(request, s.ana, s.group.id);
        expect(list.data).toHaveLength(1);
        expect(list.data[0]).toMatchObject({ lenderId: s.luis.id, borrowerId: s.mariana.id, amountInCents: 10_000 });
    });

    test("R4: el miembro siempre queda en el par y el otro lado se completa con «Tú»", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.luis, "/prestamos/nuevo");
        await expect(page).toHaveURL(NEW_LOAN);
        await page.getByLabel("Quién recibe").selectOption(s.mariana.id);
        await expect(page.getByLabel("Quién presta")).toHaveValue(s.luis.id);
        await page.getByLabel("Monto", { exact: true }).fill("50.00");
        await page.getByLabel("Descripción").fill("Yo presto");
        await page.getByTestId("submit").click();
        await created(page);
        await page.getByTestId("register").click();
        await page.getByLabel("Quién presta").selectOption(s.ana.id);
        await expect(page.getByLabel("Quién recibe")).toHaveValue(s.luis.id);
        await page.getByLabel("Monto", { exact: true }).fill("20.00");
        await page.getByLabel("Descripción").fill("Me prestaron");
        await page.getByTestId("submit").click();
        await created(page);
        await expect(rows(page)).toHaveCount(2);
        const list = await listLoansViaApi(request, s.luis, s.group.id);
        const yoPresto = list.data.find((loan) => loan.description === "Yo presto");
        const mePrestaron = list.data.find((loan) => loan.description === "Me prestaron");
        expect([yoPresto?.lenderId, yoPresto?.borrowerId]).toEqual([s.luis.id, s.mariana.id]);
        expect([mePrestaron?.lenderId, mePrestaron?.borrowerId]).toEqual([s.ana.id, s.luis.id]);
    });

    test("R4: mismo miembro en ambos lados da error sin POST; 1000 caracteres se registran y 1001 no; monto vacío o 0 no envía", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const writes = trackWrites(page);
        await open(page, s.ana, "/prestamos/nuevo");
        await page.getByLabel("Quién presta").selectOption(s.luis.id);
        await page.getByLabel("Quién recibe").evaluate((node, id) => {
            const select = node as HTMLSelectElement;
            select.value = id;
            select.dispatchEvent(new Event("change", { bubbles: true }));
        }, s.luis.id);
        await page.getByLabel("Monto", { exact: true }).fill("10.00");
        await page.getByLabel("Descripción").fill("Mismo");
        await page.getByTestId("submit").click();
        await expect(page.getByText("El préstamo necesita dos personas distintas.")).toBeVisible();
        await page.getByLabel("Quién recibe").selectOption(s.mariana.id);
        await page.getByLabel("Monto", { exact: true }).fill("");
        await page.getByTestId("submit").click();
        await expect(page.getByText("Escribe un monto válido, mayor a $0.00.")).toBeVisible();
        await page.getByLabel("Monto", { exact: true }).fill("0");
        await page.getByTestId("submit").click();
        await expect(page.getByText("Escribe un monto válido, mayor a $0.00.")).toBeVisible();
        await page.getByLabel("Monto", { exact: true }).fill("10.00");
        await page.getByLabel("Descripción").fill("a".repeat(1001));
        await page.getByTestId("submit").click();
        await expect(page.getByText("La descripción puede tener hasta 1,000 caracteres.")).toBeVisible();
        expect(writes.urls).toEqual([]);
        await page.getByLabel("Descripción").fill("a".repeat(1000));
        await page.getByTestId("submit").click();
        await created(page);
        expect(writes.urls).toEqual(["/api/v1/prestamos"]);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("R4: la lectora por URL directa ve el aviso en el modal, sin formulario enviable", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const writes = trackWrites(page);
        await open(page, s.rea, "/prestamos/nuevo");
        await expect(page).toHaveURL(NEW_LOAN);
        await expect(form(page).getByTestId("read-only")).toContainText("no puedes registrar préstamos");
        await expect(page.getByTestId("submit")).toHaveCount(0);
        await form(page).getByRole("button", { name: "Cerrar", exact: true }).click();
        await expect(form(page)).toHaveCount(0);
        await expect(page).toHaveURL(/\/prestamos$/);
        expect(writes.urls).toEqual([]);
    });

    test("R3: el enlace anterior conserva la query y «atrás» no reabre el modal; cerrar con datos pide descartar", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await open(page, s.ana, `/prestamos/nuevo?estado=todos`);
        await expect(page).toHaveURL(/\/prestamos\(modal:prestamo\/nuevo\)\?estado=todos$/);
        await form(page).getByRole("button", { name: "Volver a préstamos" }).click();
        await expect(form(page)).toHaveCount(0);
        await expect(page).toHaveURL(/\/prestamos\?estado=todos$/);
        await page.getByTestId("register").click();
        await page.getByLabel("Descripción").fill("Sin registrar");
        await page.keyboard.press("Escape");
        await expect(page.getByRole("alertdialog")).toContainText("¿Descartar el préstamo?");
        await page.getByRole("button", { name: "Descartar", exact: true }).click();
        await expect(page.getByLabel("Descripción")).toHaveCount(0);
        await page.goBack();
        await expect(page.getByLabel("Descripción")).toHaveCount(0);
    });

    test("R3: a 412 px el alta es hoja inferior y a 360 px una descripción de 200 caracteres no desborda", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        expect((await anaLoan(s, 10_000, "d".repeat(200))).status).toBe(201);
        await page.setViewportSize({ width: 360, height: 800 });
        await open(page, s.ana, "/prestamos");
        await expect(rows(page)).toHaveCount(1);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.setViewportSize({ width: 412, height: 900 });
        await page.getByTestId("register").click();
        await expect(page.getByLabel("Descripción")).toBeVisible();
        await expect
            .poll(async () => {
                const box = await page.locator("zx-modal-frame").boundingBox();
                return box ? [Math.round(box.width), Math.round(box.y + box.height)] : null;
            })
            .toEqual([412, 900]);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("R3, R17: un hogar de un solo miembro avisa y un préstamo de estado desconocido se muestra tal cual", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await anaLoan(s);
        await page.route("**/api/v1/prestamos?*", async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as { data: { status: string }[] };
            body.data[0].status = "ARCHIVED";
            await route.fulfill({ response, json: body });
        });
        await open(page, s.luis, "/prestamos?estado=todos");
        await expect(page.getByTestId("status-badge").first()).toContainText("ARCHIVED");
        await expect(rows(page)).toHaveCount(1);
    });
});

test.describe("modal de alta: medidas del mockup", () => {
    test("«Cerrar» sin borde, campos sobre `surface-container-low` y rótulos en label-md", async ({
        page,
        request,
    }, info) => {
        const s = await scenario(page, request);
        await open(page, s.luis, "/prestamos/nuevo");
        const close = form(page).getByRole("button", { name: "Cerrar modal" });
        const side = info.project.name === "mobile" ? 44 : 40;
        await expect.poll(async () => Math.round((await close.boundingBox())?.width ?? 0)).toBe(side);
        expect(Math.round((await close.boundingBox())?.height ?? 0)).toBe(side);
        await expect(close).toHaveCSS("border-top-width", "0px");
        const amount = form(page).getByLabel("Monto", { exact: true });
        const expected = await page.evaluate(() => {
            const probe = document.body.appendChild(document.createElement("i"));
            probe.style.background = "var(--zx-surface-container-low)";
            const color = getComputedStyle(probe).backgroundColor;
            probe.remove();
            return color;
        });
        await expect(amount).toHaveCSS("background-color", expected);
        await expect(form(page).locator("label[data-field-label]").first()).toHaveCSS("font-size", "12px");
    });
});

test.describe("E3 detalle, abonos y liquidación", () => {
    test("R5, R6: el detalle muestra monto, saldo, barra y abonos recientes primero; sin abonos lo dice", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await anaLoan(s);
        await open(page, s.luis, `/prestamos/${id}`);
        await expect(page.getByText("Todavía no hay abonos")).toBeVisible();
        await expect(page.getByTestId("action-hint").or(page.getByTestId("open-pay")).first()).toBeVisible();
        expect((await payViaApi(request, s.luis, id, 50_000)).status).toBe(201);
        expect((await payViaApi(request, s.luis, id, 70_000)).status).toBe(201);
        await page.reload();
        const loan = await getLoanViaApi(request, s.luis, id);
        expect(loan.remainingInCents).toBe(180_000);
        await expect(page.getByTestId("detail-initial")).toContainText("$3,000.00");
        await expect(page.getByTestId("detail-remaining")).toContainText("$1,800.00");
        await expect(page.getByTestId("detail-paid")).toContainText("$1,200.00");
        await expect(page.getByRole("progressbar").first()).toHaveAttribute("aria-valuenow", "40");
        const payments = page.getByTestId("payment-row");
        await expect(payments).toHaveCount(2);
        await expect(payments.first()).toContainText("$700.00");
        await expect(payments.first()).toContainText("Saldo tras el abono: $1,800.00");
        await expect(payments.last()).toContainText("$500.00");
        const api = await listPaymentsViaApi(request, s.luis, id);
        expect(api.data[0]?.amountInCents).toBe(70_000);
    });

    test("R5: la persona ajena ve el mismo texto de acceso para un préstamo existente y para un id inexistente", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await anaLoan(s);
        await open(page, s.outsider, `/prestamos/${id}`);
        await expect(page.getByText("No tienes acceso a este préstamo o ya no existe")).toBeVisible();
        await page.goto("/prestamos/00000000-0000-4000-8000-000000000000");
        await expect(page.getByText("No tienes acceso a este préstamo o ya no existe")).toBeVisible();
    });

    test("R6: el prestatario abona $1,000.00, saldo y barra cambian sin recargar; tope, «Pagar todo» y préstamo pagado", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await anaLoan(s);
        await recordAnimations(page);
        await open(page, s.luis, `/prestamos/${id}`);
        await page.getByTestId("open-pay").click();
        await expect(page.getByTestId("pay-panel")).toBeVisible();
        await expect(
            page.locator("[data-testid=pay-panel]").locator("xpath=ancestor::*[contains(@class,'zx-pane')]"),
        ).toHaveCount(1);
        await expect(page.getByTestId("pay-notice")).toContainText(
            "Se descuenta del balance entre ustedes en Balances",
        );
        const writes = trackWrites(page);
        await page.getByLabel("Monto del abono").fill("3000.01");
        await page.getByTestId("pay-confirm").click();
        await expect(page.getByText("El abono no puede superar el saldo pendiente ($3,000.00).")).toBeVisible();
        expect(writes.urls).toEqual([]);
        await page.getByLabel("Monto del abono").fill("1000.00");
        await page.getByTestId("pay-confirm").click();
        await expect(toast(page, "Abono registrado.")).toBeVisible();
        await expect(page.getByTestId("detail-remaining")).toContainText("$2,000.00");
        await expect(page.getByRole("progressbar").first()).toHaveAttribute("aria-valuenow", "33");
        await expect(page.getByTestId("payment-row")).toHaveCount(1);
        await expect(page.getByTestId("payment-row")).toContainText("Saldo tras el abono: $2,000.00");
        await expect.poll(() => animations(page)).toContain("zx-value-flash");
        await page.getByTestId("open-pay").click();
        await page.getByTestId("pay-all").click();
        await expect(page.getByLabel("Monto del abono")).toHaveValue(/2,?000\.00/);
        await page.getByTestId("pay-confirm").click();
        await expect(toast(page, "Préstamo pagado por completo.")).toBeVisible();
        await expect(page.getByTestId("status-badge").first()).toContainText("Pagado");
        await expect(page.getByTestId("open-pay")).toHaveCount(0);
        await expect(page.getByTestId("liquidate")).toHaveCount(0);
        await expect(page.getByTestId("action-hint")).toHaveText("Este préstamo ya está pagado.");
        expect(writes.urls).toEqual([`/api/v1/prestamos/${id}/abonos`, `/api/v1/prestamos/${id}/abonos`]);
        for (const headers of writes.headers) {
            expect(headers["idempotency-key"]).toBeUndefined();
        }
        const again = await payViaApi(request, s.luis, id, 100);
        expect(again.status).toBe(409);
    });

    test("R6, R14: el prestamista miembro no ve «Registrar abono» y el prestatario miembro no ve «Liquidar»; la administradora ve ambos", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await peerLoan(s);
        await open(page, s.luis, `/prestamos/${id}`);
        await expect(page.getByTestId("liquidate")).toBeVisible();
        await expect(page.getByTestId("open-pay")).toHaveCount(0);
        await expect(page.getByTestId("action-hint")).toContainText("Abona quien recibió el préstamo");
        await page.context().clearCookies();
        await page.evaluate(() => {
            sessionStorage.clear();
            localStorage.clear();
        });
        await open(page, s.mariana, `/prestamos/${id}`);
        await expect(page.getByTestId("open-pay")).toBeVisible();
        await expect(page.getByTestId("liquidate")).toHaveCount(0);
        await expect(page.getByTestId("action-hint")).toContainText("Libera el préstamo quien lo otorgó");
        await page.context().clearCookies();
        await page.evaluate(() => {
            sessionStorage.clear();
            localStorage.clear();
        });
        await open(page, s.ana, `/prestamos/${id}`);
        await expect(page.getByTestId("open-pay")).toBeVisible();
        await expect(page.getByTestId("liquidate")).toBeVisible();
    });

    test("R7: la prestamista liquida con el diálogo (saldo y aviso), Escape cierra y devuelve el foco; al confirmar queda pagado con un abono por el saldo", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await anaLoan(s);
        expect((await payViaApi(request, s.luis, id, 40_000)).status).toBe(201);
        await open(page, s.ana, `/prestamos/${id}`);
        const button = page.getByTestId("liquidate");
        await button.click();
        const dialog = dialogOf(page);
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText("$2,600.00");
        await expect(dialog).toContainText("no mueve dinero de tus cuentas");
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(button).toBeFocused();
        const writes = trackWrites(page);
        await button.click();
        await dialogOf(page).getByRole("button", { name: "Liquidar", exact: true }).click();
        await expect(toast(page, "Préstamo liquidado.")).toBeVisible();
        await expect(page.getByTestId("status-badge").first()).toContainText("Pagado");
        await expect(page.getByTestId("payment-row")).toHaveCount(2);
        expect(writes.urls).toEqual([`/api/v1/prestamos/${id}/liquidar`]);
        const loan = await getLoanViaApi(request, s.ana, id);
        expect(loan.status).toBe("PAID");
        const payments = await listPaymentsViaApi(request, s.ana, id);
        expect(payments.data[0]?.amountInCents).toBe(260_000);
        await expect(page.getByTestId("action-hint")).toHaveText("Este préstamo ya está pagado.");
    });
});

test.describe("E4 Balances y enlaces", () => {
    test("R16: los netos suben con el préstamo y vuelven a cero tras abonar y liquidar, al recargar; Mi parte enlaza el préstamo y no el abono", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const requested: string[] = [];
        await open(page, s.luis, "/balances/mi-parte");
        await expect(page.getByTestId("my-share-headline")).toHaveText("Estás al corriente");
        const { id } = await anaLoan(s, 10_000, "Préstamo de balance");
        await page.reload();
        await expect(page.getByTestId("my-share-headline")).toHaveText("Debes $100.00", { timeout: 15_000 });
        const nets = await balancesViaApi(request, s.ana, s.group.id);
        expect(nets.find((net) => net.userId === s.ana.id)?.netInCents).toBe(10_000);
        expect(nets.find((net) => net.userId === s.luis.id)?.netInCents).toBe(-10_000);
        expect((await payViaApi(request, s.luis, id, 4000)).status).toBe(201);
        await page.reload();
        await expect(page.getByTestId("my-share-headline")).toHaveText("Debes $60.00", { timeout: 15_000 });
        await expect(page.locator("zx-my-share-line-row a[data-testid='loan-line-link']")).toHaveCount(1);
        await expect(page.locator("zx-my-share-line-row")).toHaveCount(2);
        await expect(page.locator("zx-my-share-line-row a")).toHaveCount(1);
        expect((await liquidateViaApi(request, s.ana, id)).status).toBe(200);
        await page.reload();
        await expect(page.getByTestId("my-share-headline")).toHaveText("Estás al corriente", { timeout: 15_000 });
        for (const net of await balancesViaApi(request, s.ana, s.group.id)) {
            expect(net.netInCents).toBe(0);
        }
        page.on("request", (req) => requested.push(req.url()));
        await page.getByTestId("loan-line-link").first().click();
        await expect(page).toHaveURL(`/prestamos/${id}`);
        await page.waitForLoadState("networkidle");
        expect(requested.some((url) => /\/(balances?|deudas)/.test(new URL(url).pathname))).toBe(false);
    });

    test("R16: «Ver préstamos e inversiones» del detalle del hogar abre /prestamos con ese hogar y sin hogar en la URL", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await signIn(page, s.luis);
        await page.goto(`/grupo/${s.group.id}`);
        await page.getByTestId("view-loans").click();
        await expect(page).toHaveURL(/\/prestamos$/);
        await expect(page.getByTestId("loans-kicker")).toHaveText("Hogar · Familia Gómez");
    });

    test("R16: ?hogar= de un hogar propio lo activa, de uno ajeno se ignora, y el aviso de Balances está en el alta", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await signIn(page, s.luis);
        await page.goto(`/prestamos?hogar=${s.group.id}`);
        await expect(page).toHaveURL(/\/prestamos$/);
        await expect(page.getByTestId("balances-note")).toContainText("balance entre ustedes");
        await page.goto("/prestamos?hogar=00000000-0000-4000-8000-0000000000aa");
        await expect(page).toHaveURL(/\/prestamos$/);
        await expect(page.getByTestId("loans-kicker")).toHaveText("Hogar · Familia Gómez");
    });
});

test.describe("E5 inversiones: alta y lista", () => {
    test("R8, R9: la administradora registra «Fondo CETES» con 10.5 y otra sin tasa; la tarjeta muestra tasa, total $0.00 e insignia", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await open(page, s.ana, "/inversiones");
        await expect(page.getByText("Todavía no hay inversiones en este hogar")).toBeVisible();
        await page.getByRole("link", { name: "Registrar inversión" }).first().click();
        await expect(page).toHaveURL(NEW_INVESTMENT);
        await expect(form(page).getByRole("heading", { name: "Registrar inversión" })).toBeVisible();
        await expect(form(page).getByText("Hogar: Familia Gómez")).toBeVisible();
        const first = page.waitForRequest(
            (req) => req.method() === "POST" && req.url().endsWith("/api/v1/inversiones"),
        );
        await page.getByLabel("Nombre").fill("Fondo CETES");
        await page.getByLabel("Rendimiento esperado").fill("10.5");
        await page.getByTestId("submit").click();
        expect((await first).postDataJSON()).toMatchObject({ name: "Fondo CETES", expectedReturn: 10.5 });
        await registered(page);
        await expect(cards(page)).toHaveCount(1);
        await expect(page.getByRole("link", { name: "Ver inversión" })).toBeVisible();
        await page.getByTestId("register").click();
        const second = page.waitForRequest(
            (req) => req.method() === "POST" && req.url().endsWith("/api/v1/inversiones"),
        );
        await page.getByLabel("Nombre").fill("Fondo CETES");
        await page.getByTestId("submit").click();
        const body = (await second).postDataJSON() as Record<string, unknown>;
        expect("expectedReturn" in body).toBe(false);
        await registered(page);
        await expect(cards(page)).toHaveCount(2);
        const withRate = cards(page).filter({ hasText: "10.5 % anual" });
        await expect(withRate).toHaveCount(1);
        await expect(withRate.getByTestId("investment-invested")).toContainText("$0.00");
        await expect(withRate.getByTestId("status-badge")).toContainText("Activa");
        await expect(cards(page).filter({ hasNotText: "10.5 % anual" }).getByTestId("investment-rate")).toHaveCount(0);
        const list = await listInvestmentsViaApi(request, s.ana, s.group.id);
        expect(list.data.filter((item) => item.name === "Fondo CETES")).toHaveLength(2);
    });

    test("R9: las tasas 1000.01, 1.234 y -1 se rechazan sin POST; 120 caracteres se registran y 121 no", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const writes = trackWrites(page);
        await open(page, s.ana, "/inversiones/nueva");
        await page.getByLabel("Nombre").fill("Fondo");
        for (const rate of ["1000.01", "1.234", "-1"]) {
            await page.getByLabel("Rendimiento esperado").fill(rate);
            await page.getByTestId("submit").click();
            await expect(
                page.getByText("Escribe un porcentaje entre 0 y 1,000, con a lo sumo 2 decimales."),
            ).toBeVisible();
        }
        await page.getByLabel("Rendimiento esperado").fill("");
        await page.getByLabel("Nombre").fill("a".repeat(121));
        await page.getByTestId("submit").click();
        await expect(page.getByText("El nombre puede tener hasta 120 caracteres.")).toBeVisible();
        expect(writes.urls).toEqual([]);
        await page.getByLabel("Nombre").fill("a".repeat(120));
        await page.getByTestId("submit").click();
        await registered(page);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("R3, R9: el miembro y la lectora no ven «Registrar inversión» y por URL directa ven el aviso en el modal", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const writes = trackWrites(page);
        await open(page, s.luis, "/inversiones");
        await expect(page.getByRole("link", { name: "Registrar inversión" })).toHaveCount(0);
        await expect(page.getByTestId("only-admin")).toContainText(
            "Solo la administración del hogar registra inversiones",
        );
        await page.goto("/inversiones/nueva");
        await expect(page).toHaveURL(NEW_INVESTMENT);
        await expect(form(page).getByTestId("read-only")).toContainText(
            "Solo la administración del hogar puede registrar inversiones.",
        );
        await expect(page.getByTestId("submit")).toHaveCount(0);
        await form(page).getByRole("button", { name: "Cerrar", exact: true }).click();
        await expect(form(page)).toHaveCount(0);
        await expect(page).toHaveURL(/\/inversiones$/);
        expect(writes.urls).toEqual([]);
    });

    test("R3, R9: la lectora por URL directa ve el aviso, sin formulario enviable", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.rea, "/inversiones/nueva");
        await expect(page).toHaveURL(NEW_INVESTMENT);
        await expect(form(page).getByTestId("read-only")).toBeVisible();
        await expect(page.getByTestId("submit")).toHaveCount(0);
    });

    test("R3: el enlace anterior conserva la query, «atrás» no reabre el modal y cerrar con datos pide descartar", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await open(page, s.ana, "/inversiones/nueva?pagina=1");
        await expect(form(page).getByRole("button", { name: "Volver a inversiones" })).toBeVisible();
        await form(page).getByRole("button", { name: "Volver a inversiones" }).click();
        await expect(form(page)).toHaveCount(0);
        await expect(page).toHaveURL(/\/inversiones$/);
        await page.getByTestId("register").click();
        await page.getByLabel("Nombre").fill("Sin registrar");
        await page.keyboard.press("Escape");
        await expect(page.getByRole("alertdialog")).toContainText("¿Descartar la inversión?");
        await page.getByRole("button", { name: "Descartar", exact: true }).click();
        await expect(page.getByLabel("Nombre")).toHaveCount(0);
        await page.goBack();
        await expect(page.getByLabel("Nombre")).toHaveCount(0);
    });

    test("R3: a 412 px el alta es hoja inferior y a 360 px un nombre de 120 caracteres sin espacios no desborda", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const inv = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "n".repeat(120) });
        expect(inv.status).toBe(201);
        await page.setViewportSize({ width: 360, height: 800 });
        await open(page, s.ana, "/inversiones");
        await expect(cards(page)).toHaveCount(1);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.goto(`/inversiones/${inv.id}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.goto("/inversiones");
        await page.setViewportSize({ width: 412, height: 900 });
        await page.getByTestId("register").click();
        await expect(page.getByLabel("Nombre")).toBeVisible();
        await expect
            .poll(async () => {
                const box = await page.locator("zx-modal-frame").boundingBox();
                return box ? [Math.round(box.width), Math.round(box.y + box.height)] : null;
            })
            .toEqual([412, 900]);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("R8, R17: con rendimiento negativo la tarjeta muestra icono, signo y «Pérdida»", async ({ page, request }) => {
        const s = await scenario(page, request);
        const { id } = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Bonos" });
        expect((await returnViaApi(request, s.ana, id, -20_000)).status).toBe(201);
        await open(page, s.ana, "/inversiones");
        const card = cards(page).first();
        await expect(card.getByTestId("return-amount")).toContainText("−$200.00");
        await expect(card.getByTestId("return-label")).toHaveText("Pérdida");
        await expect(card.getByTestId("return-icon")).toHaveText("trending_down");
    });

    test("R9: un nombre repetido se registra sin error", async ({ page, request }) => {
        const s = await scenario(page, request);
        await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Repetido" });
        await open(page, s.ana, "/inversiones/nueva");
        await page.getByLabel("Nombre").fill("Repetido");
        await page.getByTestId("submit").click();
        await registered(page);
        const list = await listInvestmentsViaApi(request, s.ana, s.group.id);
        expect(list.data.filter((item) => item.name === "Repetido")).toHaveLength(2);
    });
});

test.describe("E6 aportes", () => {
    async function fund(s: LoansScenario) {
        const created = await createInvestmentViaApi(s.request, s.ana, {
            groupId: s.group.id,
            name: "Fondo CETES",
            expectedReturn: 10.5,
        });
        return created.id;
    }

    test("R10, R11: el miembro aporta desde débito, efectivo y tarjeta; saldos, total, barras y filas cambian sin recargar", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const id = await fund(s);
        const writes = trackWrites(page);
        await open(page, s.luis, `/inversiones/${id}`);
        await expect(page.getByRole("heading", { name: "Todavía no hay aportes" })).toBeVisible();
        await expect(page.getByTestId("investment-notice")).toContainText("Los aportes se descuentan de tu cuenta");
        await page.getByTestId("open-contribute").click();
        await expect(page.getByTestId("contribute-panel")).toBeVisible();
        await page.getByRole("radio", { name: /Nómina Luis/ }).click();
        await page.getByLabel("Monto del aporte").fill("600.00");
        await expect(page.getByTestId("expense-note")).toHaveText("Se registrará un egreso de $600.00 en Nómina Luis.");
        await page.getByTestId("contribute-confirm").click();
        await expect(toast(page, "Aporte registrado.")).toBeVisible();
        await expect(page.getByTestId("detail-invested")).toContainText("$600.00");
        await expect(page.getByTestId("contribution-row")).toHaveCount(1);
        await expect(page.getByTestId("member-row")).toHaveCount(1);
        expect(await balanceOf(request, s.luis, s.debit.luis.id)).toBe(440_000);
        await page.goto(`/cuentas/${s.debit.luis.id}`);
        await expect(page.getByText("$4,400.00").first()).toBeVisible();
        await page.goto(`/inversiones/${id}`);
        await page.getByTestId("open-contribute").click();
        await page.getByRole("radio", { name: /Efectivo Luis/ }).click();
        await page.getByLabel("Monto del aporte").fill("100.00");
        await page.getByTestId("contribute-confirm").click();
        await expect(page.getByTestId("detail-invested")).toContainText("$700.00");
        expect(await balanceOf(request, s.luis, s.cash.id)).toBe(90_000);
        await page.getByTestId("open-contribute").click();
        await page.getByRole("radio", { name: /Tarjeta Luis/ }).click();
        await page.getByLabel("Monto del aporte").fill("1000.00");
        await page.getByTestId("contribute-confirm").click();
        await expect(page.getByTestId("detail-invested")).toContainText("$1,700.00");
        await expect(page.getByTestId("contribution-row")).toHaveCount(3);
        const card = await request.get(`/api/v1/cuentas/${s.card.id}`, {
            headers: { Authorization: `Bearer ${s.accounts.luis.token}` },
        });
        expect(((await card.json()) as { availableCreditInCents: number }).availableCreditInCents).toBe(300_000);
        const total = (await listContributionsViaApi(request, s.luis, id)).data.reduce(
            (sum, item) => sum + item.amountInCents,
            0,
        );
        expect(total).toBe(170_000);
        expect((await getInvestmentViaApi(request, s.luis, id)).investedInCents).toBe(170_000);
        expect(writes.urls.every((url) => url === `/api/v1/inversiones/${id}/aportes`)).toBe(true);
        for (const headers of writes.headers) {
            expect(headers["idempotency-key"]).toBeUndefined();
        }
    });

    test("R11: 409 de saldo muestra el disponible junto al campo con el panel abierto y lo escrito; 409 de crédito su texto", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const id = await fund(s);
        await open(page, s.luis, `/inversiones/${id}`);
        await page.getByTestId("open-contribute").click();
        await page.getByRole("radio", { name: /Nómina Luis/ }).click();
        await page.getByLabel("Monto del aporte").fill("6000.00");
        await page.getByTestId("contribute-confirm").click();
        await expect(page.getByText("No hay saldo suficiente en Nómina Luis: disponible $5,000.00.")).toBeVisible();
        await expect(page.getByTestId("contribute-panel")).toBeVisible();
        await expect(page.getByLabel("Monto del aporte")).toHaveValue("6000.00");
        await page.getByRole("radio", { name: /Tarjeta Luis/ }).click();
        await page.getByLabel("Monto del aporte").fill("4000.01");
        await page.getByTestId("contribute-confirm").click();
        await expect(
            page.getByText("El aporte supera el crédito disponible de Tarjeta Luis: $4,000.00."),
        ).toBeVisible();
        expect((await getInvestmentViaApi(request, s.luis, id)).investedInCents).toBe(0);
    });

    test("R10: dos miembros con $600.00 y $400.00 muestran 60 % y 40 % con sus nombres y las pestañas cambian vista", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const id = await fund(s);
        expect((await contributeViaApi(request, s.luis, id, s.debit.luis.id, 60_000)).status).toBe(201);
        expect((await contributeViaApi(request, s.mariana, id, s.debit.mariana.id, 40_000)).status).toBe(201);
        await open(page, s.luis, `/inversiones/${id}`);
        const members = page.getByTestId("member-row");
        await expect(members).toHaveCount(2);
        await expect(members.first().getByTestId("member-share")).toHaveText("60 %");
        await expect(members.first().getByTestId("member-name")).toHaveText("Tú");
        await expect(members.last().getByTestId("member-share")).toHaveText("40 %");
        await expect(members.last().getByTestId("member-name")).toHaveText(s.mariana.name);
        await expect(page.getByTestId("detail-invested")).toContainText("$1,000.00");
        await expect(page.getByRole("progressbar").first()).toHaveAttribute("aria-valuenow", "60");
        await tab(page, "Rendimientos").click();
        await expect(page).toHaveURL(/vista=rendimientos/);
        await expect(page.getByText("Todavía no hay rendimientos")).toBeVisible();
        await tab(page, "Aportes").click();
        await expect(page).not.toHaveURL(/vista=/);
        await expect(page.getByTestId("contribution-row")).toHaveCount(2);
    });

    test("R11, R13: la lectora no ve «Registrar aporte» y lo explica; quien no tiene cuentas ve la alerta; la ajena no ve nombres de cuentas ajenas", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const id = await fund(s);
        expect((await contributeViaApi(request, s.luis, id, s.debit.luis.id, 10_000)).status).toBe(201);
        await open(page, s.rea, `/inversiones/${id}`);
        await expect(page.getByTestId("open-contribute")).toHaveCount(0);
        await expect(page.getByTestId("contribute-hint")).toHaveText(
            "Solo los miembros del hogar con permiso de escritura pueden aportar.",
        );
        await expect(page.locator("body")).not.toContainText("Nómina Luis");
        const bare = await registerViaApi(request, newUser("Sin Cuentas"));
        const bareId = await idOf(request, bare);
        await s.groups.addMember(s.group.id, bareId, "MEMBER");
        await page.context().clearCookies();
        await page.evaluate(() => {
            sessionStorage.clear();
            localStorage.clear();
        });
        await open(page, bare, `/inversiones/${id}`);
        await page.getByTestId("open-contribute").click();
        await expect(page.getByTestId("no-account")).toContainText("Necesitas una cuenta para aportar.");
        await expect(page.getByRole("link", { name: "Agregar una cuenta" })).toHaveAttribute("href", "/cuentas/nueva");
        await expect(page.locator("body")).not.toContainText("Nómina Luis");
    });
});

test.describe("E7 rendimientos", () => {
    test("R12: la administradora registra ganancia y pérdida (con diálogo), el acumulado es la suma con signo y ningún saldo cambia", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Fondo" });
        const before = await balanceOf(request, s.ana, s.debit.ana.id);
        await open(page, s.ana, `/inversiones/${id}`);
        await page.getByTestId("open-return").click();
        await page.getByLabel("Monto", { exact: true }).fill("500.00");
        const gain = page.waitForRequest((req) => req.method() === "POST" && req.url().endsWith("/rendimientos"));
        await page.getByTestId("return-confirm").click();
        expect((await gain).postDataJSON()).toEqual({ amountInCents: 50_000 });
        await expect(toast(page, "Rendimiento registrado.")).toBeVisible();
        await expect(page.getByTestId("detail-returns")).toContainText("+$500.00");
        await page.getByTestId("open-return").click();
        await page.getByRole("radio", { name: "Pérdida" }).click();
        await page.getByLabel("Monto", { exact: true }).fill("200.00");
        await page.getByLabel("Descripción (opcional)").fill("Caída del mercado");
        await page.getByTestId("return-confirm").click();
        const dialog = dialogOf(page);
        await expect(dialog).toContainText("¿Registrar una pérdida de $200.00?");
        await dialog.getByRole("button", { name: "Cancelar" }).click();
        expect((await listReturnsViaApi(request, s.ana, id)).total).toBe(1);
        const loss = page.waitForRequest((req) => req.method() === "POST" && req.url().endsWith("/rendimientos"));
        await page.getByTestId("return-confirm").click();
        await dialogOf(page).getByRole("button", { name: "Registrar pérdida" }).click();
        expect((await loss).postDataJSON()).toEqual({ amountInCents: -20_000, description: "Caída del mercado" });
        await expect(page.getByTestId("detail-returns")).toContainText("+$300.00");
        await expect(page.getByTestId("detail-returns").getByTestId("return-label")).toHaveText("Ganancia");
        await expect(page.getByTestId("detail-returns").getByTestId("return-icon")).toHaveText("trending_up");
        await tab(page, "Rendimientos").click();
        const returns = page.getByTestId("return-row");
        await expect(returns).toHaveCount(2);
        await expect(returns.first().getByTestId("return-amount")).toHaveText("−$200.00");
        await expect(returns.last().getByTestId("return-amount")).toHaveText("+$500.00");
        await expect(returns.getByTestId("return-label")).toHaveCount(0);
        expect((await getInvestmentViaApi(request, s.ana, id)).totalReturnInCents).toBe(30_000);
        expect(await balanceOf(request, s.ana, s.debit.ana.id)).toBe(before);
    });

    test("R12: la descripción de 500 caracteres se registra y la de 501 no envía; sin descripción el cuerpo no la trae; el miembro no ve el botón", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Fondo" });
        const writes = trackWrites(page);
        await open(page, s.ana, `/inversiones/${id}`);
        await page.getByTestId("open-return").click();
        await page.getByLabel("Monto", { exact: true }).fill("10.00");
        await page.getByLabel("Descripción (opcional)").fill("a".repeat(501));
        await page.getByTestId("return-confirm").click();
        await expect(page.getByText("La descripción puede tener hasta 500 caracteres.")).toBeVisible();
        expect(writes.urls).toEqual([]);
        await page.getByLabel("Descripción (opcional)").fill("a".repeat(500));
        await page.getByTestId("return-confirm").click();
        await expect(page.getByTestId("detail-returns")).toContainText("+$10.00");
        await page.getByTestId("open-return").click();
        const bare = page.waitForRequest((req) => req.method() === "POST" && req.url().endsWith("/rendimientos"));
        await page.getByLabel("Monto", { exact: true }).fill("5.00");
        await page.getByTestId("return-confirm").click();
        expect(((await bare).postDataJSON() as Record<string, unknown>)["description"]).toBeUndefined();
        await tab(page, "Rendimientos").click();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.context().clearCookies();
        await page.evaluate(() => {
            sessionStorage.clear();
            localStorage.clear();
        });
        await open(page, s.luis, `/inversiones/${id}`);
        await expect(page.getByTestId("open-return")).toHaveCount(0);
        await expect(page.getByTestId("return-hint")).toHaveText(
            "Solo la administración del hogar registra rendimientos.",
        );
    });
});

test.describe("E8 errores y doble envío sin clave", () => {
    test("R14: un doble clic en cada una de las seis acciones deja un solo registro y ninguna petición lleva Idempotency-Key", async ({
        page,
        request,
    }) => {
        test.slow();
        const s = await scenario(page, request);
        const writes = trackWrites(page);
        await open(page, s.ana, "/prestamos/nuevo");
        await fillLoanForm(page, s.ana.id, s.luis.id, "300.00", "Doble clic");
        await page.getByTestId("submit").dblclick();
        await created(page);
        const loans = await listLoansViaApi(request, s.ana, s.group.id);
        expect(loans.data.filter((loan) => loan.description === "Doble clic")).toHaveLength(1);
        const loanId = loans.data[0]?.id ?? "";
        await page.goto(`/prestamos/${loanId}`);
        await expect(page.getByTestId("open-pay")).toBeVisible();
        await page.context().clearCookies();
        await page.evaluate(() => {
            sessionStorage.clear();
            localStorage.clear();
        });
        await open(page, s.luis, `/prestamos/${loanId}`);
        await page.getByTestId("open-pay").click();
        await page.getByLabel("Monto del abono").fill("10.00");
        await page.getByTestId("pay-confirm").dblclick();
        await expect(toast(page, "Abono registrado.")).toBeVisible();
        expect((await listPaymentsViaApi(request, s.luis, loanId)).total).toBe(1);
        await page.context().clearCookies();
        await page.evaluate(() => {
            sessionStorage.clear();
            localStorage.clear();
        });
        await open(page, s.ana, `/prestamos/${loanId}`);
        await page.getByTestId("liquidate").click();
        await dialogOf(page).getByRole("button", { name: "Liquidar", exact: true }).dblclick();
        await expect(page.getByTestId("status-badge").first()).toContainText("Pagado");
        expect((await listPaymentsViaApi(request, s.ana, loanId)).total).toBe(2);
        await page.goto("/inversiones/nueva");
        await page.getByLabel("Nombre").fill("Doble inversión");
        await page.getByTestId("submit").dblclick();
        await registered(page);
        const investments = await listInvestmentsViaApi(request, s.ana, s.group.id);
        expect(investments.data.filter((item) => item.name === "Doble inversión")).toHaveLength(1);
        const invId = investments.data[0]?.id ?? "";
        await page.goto(`/inversiones/${invId}`);
        await page.getByTestId("open-return").click();
        await page.getByLabel("Monto", { exact: true }).fill("1.00");
        await page.getByTestId("return-confirm").dblclick();
        await expect(page.getByTestId("detail-returns")).toContainText("+$1.00");
        expect((await listReturnsViaApi(request, s.ana, invId)).total).toBe(1);
        await page.context().clearCookies();
        await page.evaluate(() => {
            sessionStorage.clear();
            localStorage.clear();
        });
        await open(page, s.luis, `/inversiones/${invId}`);
        await page.getByTestId("open-contribute").click();
        await page.getByRole("radio", { name: /Nómina Luis/ }).click();
        await page.getByLabel("Monto del aporte").fill("2.00");
        await page.getByTestId("contribute-confirm").dblclick();
        await expect(page.getByTestId("detail-invested")).toContainText("$2.00");
        expect((await listContributionsViaApi(request, s.luis, invId)).total).toBe(1);
        expect(writes.urls.length).toBeGreaterThanOrEqual(6);
        for (const headers of writes.headers) {
            expect(headers["idempotency-key"]).toBeUndefined();
        }
    });

    test("R14: con la respuesta cortada tras procesarse aparece el aviso, «Revisar» muestra el registro una sola vez y un segundo envío manual crea otro", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const cut = await cutResponseOnce(page, "**/api/v1/prestamos");
        await open(page, s.ana, "/prestamos/nuevo");
        await fillLoanForm(page, s.ana.id, s.luis.id, "75.00", "Respuesta cortada");
        await page.getByTestId("submit").click();
        await expect(page.getByTestId("unknown-panel")).toContainText("No pudimos confirmar si se registró");
        expect(cut.cuts()).toBe(1);
        const after = await listLoansViaApi(request, s.ana, s.group.id);
        expect(after.data.filter((loan) => loan.description === "Respuesta cortada")).toHaveLength(1);
        await page.getByTestId("review").click();
        await expect(form(page)).toHaveCount(0);
        await expect(page).toHaveURL(/\/prestamos$/);
        await expect(rows(page).filter({ hasText: "Respuesta cortada" })).toHaveCount(1);
        await page.goto("/prestamos/nuevo");
        await fillLoanForm(page, s.ana.id, s.luis.id, "75.00", "Respuesta cortada");
        await page.getByTestId("submit").click();
        await created(page);
        const twice = await listLoansViaApi(request, s.ana, s.group.id);
        expect(twice.data.filter((loan) => loan.description === "Respuesta cortada")).toHaveLength(2);
    });

    test("R14: en el detalle el aviso de resultado desconocido y «Revisar» limpian y recargan el abono sin reenviar", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await anaLoan(s);
        const cut = await cutResponseOnce(page, `**/api/v1/prestamos/${id}/abonos`);
        await open(page, s.luis, `/prestamos/${id}`);
        await page.getByTestId("open-pay").click();
        await page.getByLabel("Monto del abono").fill("25.00");
        await page.getByTestId("pay-confirm").click();
        await expect(page.getByTestId("notice")).toContainText("No pudimos confirmar si se registró");
        expect(cut.cuts()).toBe(1);
        expect((await listPaymentsViaApi(request, s.luis, id)).total).toBe(1);
        await page.getByTestId("review").click();
        await expect(page.getByTestId("notice")).toHaveCount(0);
        await expect(page.getByTestId("payment-row")).toHaveCount(1);
        await expect(page.getByTestId("detail-remaining")).toContainText("$2,975.00");
    });

    test("R14: 409 y 422 por API devuelven los códigos esperados y la interfaz los muestra en español", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await anaLoan(s, 5000, "Pequeño");
        expect((await payViaApi(request, s.luis, id, 5000)).status).toBe(201);
        const paid = await payViaApi(request, s.luis, id, 100);
        expect(paid.status).toBe(409);
        const over = await anaLoan(s, 5000, "Tope");
        expect((await payViaApi(request, s.luis, over.id, 5001)).status).toBe(409);
        const self = await rawPost(request, s.ana, "/prestamos", {
            groupId: s.group.id,
            lenderId: s.ana.id,
            borrowerId: s.ana.id,
            amountInCents: 100,
            description: "A sí mismo",
        });
        expect(self.status).toBe(422);
        const outside = await rawPost(request, s.ana, "/prestamos", {
            groupId: s.group.id,
            lenderId: s.ana.id,
            borrowerId: s.outsider.id,
            amountInCents: 100,
            description: "A ajeno",
        });
        expect(outside.status).toBe(422);
        await page.route(`**/api/v1/prestamos/${over.id}/abonos`, async (route) => {
            await route.fulfill({ status: 409, json: { error: { code: "conflict", message: "Conflict" } } });
        });
        await open(page, s.luis, `/prestamos/${over.id}`);
        await page.getByTestId("open-pay").click();
        await page.getByLabel("Monto del abono").fill("10.00");
        await page.getByTestId("pay-confirm").click();
        await expect(page.getByTestId("notice")).toContainText("No se pudo registrar el abono.");
        for (const word of ["conflict", "forbidden", "Required", "Conflict"]) {
            await expect(page.locator("body")).not.toContainText(word, { ignoreCase: false });
        }
    });
});

test.describe("E9 privacidad y roles", () => {
    test("R13: la persona ajena recibe 403 por API y ve el texto de acceso por URL; la lectora lista y recibe 403 al escribir", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const loan = await anaLoan(s);
        const inv = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Privada" });
        expect((await listLoansRawViaApi(request, s.outsider, s.group.id)).status).toBe(403);
        expect((await getLoanRawViaApi(request, s.outsider, loan.id)).status).toBe(403);
        expect((await getInvestmentRawViaApi(request, s.outsider, inv.id)).status).toBe(403);
        expect(
            (
                await rawPost(request, s.rea, "/prestamos", {
                    groupId: s.group.id,
                    lenderId: s.ana.id,
                    borrowerId: s.luis.id,
                    amountInCents: 100,
                    description: "x",
                })
            ).status,
        ).toBe(403);
        expect((await rawPost(request, s.rea, `/prestamos/${loan.id}/abonos`, { amountInCents: 100 })).status).toBe(
            403,
        );
        expect(
            (
                await rawPost(request, s.rea, `/inversiones/${inv.id}/aportes`, {
                    accountId: s.debit.ana.id,
                    amountInCents: 100,
                })
            ).status,
        ).toBe(403);
        expect(
            (await rawPost(request, s.rea, `/inversiones/${inv.id}/rendimientos`, { amountInCents: 100 })).status,
        ).toBe(403);
        expect((await rawPost(request, s.luis, "/inversiones", { groupId: s.group.id, name: "No" })).status).toBe(403);
        expect(
            (await rawPost(request, s.luis, `/inversiones/${inv.id}/rendimientos`, { amountInCents: 100 })).status,
        ).toBe(403);
        const asLender = await peerLoan(s);
        expect((await payViaApi(request, s.luis, asLender.id, 100)).status).toBe(403);
        await open(page, s.outsider, `/inversiones/${inv.id}`);
        await expect(page.getByText("No tienes acceso a esta inversión o ya no existe")).toBeVisible();
        await page.goto(`/prestamos/${loan.id}`);
        await expect(page.getByText("No tienes acceso a este préstamo o ya no existe")).toBeVisible();
        const list = await listLoansViaApi(request, s.rea, s.group.id);
        expect(list.total).toBe(2);
    });
});

test.describe("E10 frescura", () => {
    test("R15: un préstamo de otra sesión aparece al recargar y un aporte ajeno solo tras «Actualizar»", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await open(page, s.luis, "/prestamos");
        await expect(page.getByText("Todavía no hay préstamos en este hogar")).toBeVisible();
        await anaLoan(s, 10_000, "De otra sesión");
        await page.reload();
        await expect(rows(page)).toHaveCount(1);
        const { id } = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Fondo vivo" });
        await page.goto(`/inversiones/${id}`);
        await expect(page.getByRole("heading", { name: "Todavía no hay aportes" })).toBeVisible();
        expect((await contributeViaApi(request, s.mariana, id, s.debit.mariana.id, 30_000)).status).toBe(201);
        await page.waitForTimeout(2500);
        await expect(page.getByTestId("contribution-row")).toHaveCount(0);
        await page.getByTestId("refresh").click();
        await expect(page.getByTestId("contribution-row")).toHaveCount(1);
        await expect(page.getByTestId("detail-invested")).toContainText("$300.00");
    });
});

test.describe("E11 movimiento y accesibilidad", () => {
    test("R18: los paneles entran con zx-pane, la lista y las filas con zx-item-in y el saldo con flash", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await anaLoan(s);
        const inv = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Movimiento" });
        expect((await payViaApi(request, s.luis, id, 1000)).status).toBe(201);
        await recordAnimations(page);
        await open(page, s.luis, "/prestamos");
        await expect(rows(page)).toHaveCount(1);
        await expect(page.locator(".zx-item-in").first()).toBeVisible();
        await expect.poll(() => animations(page)).toContain("zx-toast-in");
        await page.goto(`/prestamos/${id}`);
        await page.getByTestId("open-pay").click();
        await expect(page.locator(".zx-pane").first()).toBeVisible();
        await expect.poll(() => animations(page)).toContain("zx-pane-grow");
        await page.goto(`/inversiones/${inv.id}`);
        await page.getByTestId("open-contribute").click();
        await expect(page.getByTestId("contribute-panel")).toBeVisible();
        await expect.poll(() => animations(page)).toContain("zx-pane-grow");
    });

    test("R18: con reduced-motion no quedan animaciones en curso ni elementos ocultos en la lista, el detalle de préstamo y el de inversión", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await anaLoan(s);
        const inv = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Quieta" });
        expect((await contributeViaApi(request, s.luis, inv.id, s.debit.luis.id, 5000)).status).toBe(201);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await open(page, s.luis, "/prestamos");
        for (const url of ["/prestamos", `/prestamos/${id}`, `/inversiones/${inv.id}`]) {
            await page.goto(url);
            await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
            await expect(page.locator("main")).toContainText(/\$/);
            await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
            const hidden = await page.evaluate(
                () =>
                    [...document.querySelectorAll("main *")].filter((node) => {
                        const style = getComputedStyle(node);
                        return style.opacity === "0" && style.display !== "none";
                    }).length,
            );
            expect(hidden).toBe(0);
        }
    });

    test("R18: al aparecer el aviso de resultado desconocido nada por encima se mueve ni cambia de alto y el aviso ocupa solo su propio contenedor", async ({
        page,
        request,
    }) => {
        // La respuesta cortada también activa el aviso global de conexión, que empuja el contenido por diseño; aquí se mide solo el aviso de la pantalla.
        await page.addInitScript(() => {
            document.addEventListener("DOMContentLoaded", () => {
                const style = document.createElement("style");
                style.textContent = "zx-connection-banner { display: none !important; }";
                document.head.append(style);
            });
        });
        const s = await scenario(page, request);
        const { id } = await anaLoan(s);
        await cutResponseOnce(page, `**/api/v1/prestamos/${id}/abonos`);
        await open(page, s.luis, `/prestamos/${id}`);
        await page.getByTestId("open-pay").click();
        await page.getByLabel("Monto del abono").fill("5.00");
        await expect(page.getByTestId("detail-remaining")).toBeVisible();
        const top = async () =>
            await page
                .getByTestId("detail-remaining")
                .evaluate((node) => node.getBoundingClientRect().top + window.scrollY);
        const aboveHeight = () =>
            page.getByTestId("notice-region").evaluate((node) => {
                let sum = 0;
                for (let el = node.previousElementSibling; el; el = el.previousElementSibling) {
                    sum += el.getBoundingClientRect().height;
                }
                return sum;
            });
        await page.waitForTimeout(800);
        const beforeTop = await top();
        const beforeAbove = await aboveHeight();
        await page.getByTestId("pay-confirm").click();
        await expect(page.getByTestId("notice")).toBeVisible();
        await expect
            .poll(async () => (await page.getByTestId("notice-region").boundingBox())?.height ?? 0)
            .toBeGreaterThan(20);
        await page.waitForTimeout(500);
        expect(await top()).toBe(beforeTop);
        expect(await aboveHeight()).toBe(beforeAbove);
        const region = (await page.getByTestId("notice-region").boundingBox())?.height ?? 0;
        const alert = (await page.getByTestId("notice").boundingBox())?.height ?? 0;
        expect(region).toBeGreaterThanOrEqual(alert);
        await expect(page.getByTestId("notice-region")).toHaveAttribute("aria-live", "polite");
    });

    for (const dark of [false, true]) {
        test(`R19: sin desbordamiento, un h1, aria-live y contraste AA en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            const s = await scenario(page, request);
            const long = "d".repeat(1000);
            const loan = await createLoanViaApi(request, s.ana, {
                groupId: s.group.id,
                lenderId: s.ana.id,
                borrowerId: s.luis.id,
                amountInCents: 10_000,
                description: long,
            });
            expect(loan.status).toBe(201);
            const paidLoan = await peerLoan(s, 5000, "Pagado");
            expect((await payViaApi(request, s.mariana, paidLoan.id, 5000)).status).toBe(201);
            const inv = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "n".repeat(120) });
            expect((await returnViaApi(request, s.ana, inv.id, 50_000, "r".repeat(500))).status).toBe(201);
            expect((await returnViaApi(request, s.ana, inv.id, -10_000, "p".repeat(500))).status).toBe(201);
            expect((await contributeViaApi(request, s.luis, inv.id, s.debit.luis.id, 5000)).status).toBe(201);
            await open(page, s.luis, "/prestamos?estado=todos");
            await expect(rows(page)).toHaveCount(2);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await expect(page.locator("h1")).toHaveCount(1);
            const badge = async (text: string) =>
                page
                    .getByTestId("status-badge")
                    .filter({ hasText: text })
                    .first()
                    .evaluate((node) => {
                        const target = node.querySelector("zx-badge") ?? node;
                        const style = getComputedStyle(target);
                        return { fg: style.color, bg: style.backgroundColor };
                    });
            for (const label of ["Activo", "Pagado"]) {
                const colors = await badge(label);
                expect(contrast(colors.fg, colors.bg)).toBeGreaterThanOrEqual(4.5);
            }
            await page.goto(`/prestamos/${loan.id}`);
            await expect(page.locator("h1")).toHaveCount(1);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const bar = page.getByRole("progressbar").first();
            await expect(bar).toBeVisible();
            const fill = await bar.evaluate((node) => {
                const inner = node.firstElementChild as HTMLElement;
                return { fg: getComputedStyle(inner).backgroundColor, bg: getComputedStyle(node).backgroundColor };
            });
            expect(contrast(fill.fg, fill.bg)).toBeGreaterThanOrEqual(3);
            await page.goto(`/inversiones/${inv.id}`);
            await expect(page.locator("h1")).toHaveCount(1);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await tab(page, "Rendimientos").click();
            await expect(page.getByTestId("return-row")).toHaveCount(2);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            {
                const amounts = page.getByTestId("return-amount");
                const count = await amounts.count();
                for (let index = 0; index < count; index++) {
                    const colors = await amounts.nth(index).evaluate((node) => {
                        let background = "";
                        for (let el: Element | null = node; el; el = el.parentElement) {
                            const color = getComputedStyle(el).backgroundColor;
                            if (color !== "rgba(0, 0, 0, 0)" && color !== "transparent") {
                                background = color;
                                break;
                            }
                        }
                        return { fg: getComputedStyle(node).color, bg: background || "rgb(255, 255, 255)" };
                    });
                    expect(contrast(colors.fg, colors.bg)).toBeGreaterThanOrEqual(4.5);
                }
            }
            await page.goto("/inversiones");
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await expect(page.getByTestId("investment-name").first()).toBeVisible();
        });
    }

    test("R19: objetivos táctiles de 44 px en chips, filas, pestañas, botones y selector de cuenta", async ({
        page,
        request,
    }, info) => {
        const chip = { axis: "height", ...desktopMin(info.project.name, 40) } as const;
        const segment = { axis: "height", ...desktopMin(info.project.name, 36) } as const;
        const s = await scenario(page, request);
        const { id } = await anaLoan(s);
        const inv = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Táctil" });
        await open(page, s.luis, "/prestamos");
        await expectTouchTarget(rows(page).first(), { axis: "height" });
        await expectTouchTarget(page.getByRole("button", { name: "Activos", exact: true }), chip);
        await expectTouchTarget(page.getByRole("button", { name: "Los que presté", exact: true }), chip);
        await expectTouchTarget(tab(page, "Inversiones"), segment);
        await expectTouchTarget(page.getByTestId("refresh"), { axis: "height" });
        await page.goto(`/prestamos/${id}`);
        await expectTouchTarget(page.getByTestId("open-pay"), { axis: "height" });
        await page.getByTestId("open-pay").click();
        await expectTouchTarget(page.getByTestId("pay-all"), { axis: "height" });
        await expectTouchTarget(page.getByTestId("pay-confirm"), { axis: "height" });
        await page.goto("/prestamos/nuevo");
        await expectTouchTarget(page.getByTestId("submit"), { axis: "height" });
        await expectTouchTarget(form(page).getByRole("button", { name: "Volver a préstamos" }), { axis: "height" });
        await page.goto(`/inversiones/${inv.id}`);
        await expectTouchTarget(tab(page, "Rendimientos"), segment);
        await page.getByTestId("open-contribute").click();
        await expectTouchTarget(page.getByRole("radio", { name: /Nómina Luis/ }), { axis: "height" });
        await expectTouchTarget(page.getByTestId("contribute-confirm"), { axis: "height" });
        await page.context().clearCookies();
        await page.evaluate(() => {
            sessionStorage.clear();
            localStorage.clear();
        });
        await open(page, s.ana, "/inversiones/nueva");
        await expectTouchTarget(page.getByTestId("submit"), { axis: "height" });
        await expectTouchTarget(form(page).getByRole("button", { name: "Volver a inversiones" }), { axis: "height" });
    });

    test("R19: el alta de préstamo se recorre con Tab y Enter envía; el panel de abono y el de aporte se manejan con teclado", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await open(page, s.ana, "/prestamos/nuevo");
        await expect(page.getByLabel("Quién presta")).toBeFocused();
        await page.getByLabel("Quién presta").selectOption(s.ana.id);
        await page.keyboard.press("Tab");
        await expect(page.getByLabel("Quién recibe")).toBeFocused();
        await page.getByLabel("Quién recibe").selectOption(s.luis.id);
        await page.keyboard.press("Tab");
        await expect(page.getByLabel("Monto", { exact: true })).toBeFocused();
        await page.keyboard.type("12.00");
        await page.keyboard.press("Tab");
        await expect(page.getByLabel("Descripción")).toBeFocused();
        await page.keyboard.type("Teclado");
        await page.keyboard.press("Enter");
        await created(page);
        await rows(page).first().click();
        const inv = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Teclado" });
        await page.getByTestId("open-pay").focus();
        await page.keyboard.press("Enter");
        await expect(page.getByLabel("Monto del abono")).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("pay-panel")).toHaveCount(0);
        await expect(page.getByTestId("open-pay")).toBeFocused();
        await page.goto(`/inversiones/${inv.id}`);
        await page.getByTestId("open-contribute").focus();
        await page.keyboard.press("Enter");
        const card = page.getByRole("radio", { name: /Nómina Ana/ });
        await card.focus();
        await page.keyboard.press("Space");
        await expect(card).toHaveAttribute("aria-checked", "true");
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("contribute-panel")).toHaveCount(0);
        await expect(page.getByTestId("open-contribute")).toBeFocused();
    });
});

test.describe("E12 vacíos y paginación", () => {
    test("R20: una inversión sin aportes ni rendimientos muestra sus vacíos, y las pestañas conservan la vista en la URL", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Vacía" });
        await open(page, s.ana, `/inversiones/${id}`);
        await expect(page.getByRole("heading", { name: "Todavía no hay aportes" })).toBeVisible();
        await expect(page.getByText("Todavía no hay aportes de ningún miembro.")).toBeVisible();
        await tab(page, "Rendimientos").click();
        await expect(page.getByText("Todavía no hay rendimientos")).toBeVisible();
        await page.goto(`/inversiones/${id}?vista=zzz&pagina=9`);
        await expect(page).toHaveURL(new RegExp(`/inversiones/${id}$`));
    });

    test("R20: 25 inversiones paginan 20 + 5 y un solo hogar sin aportes de otro no muestra restos", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        for (let index = 1; index <= 25; index++) {
            const created = await createInvestmentViaApi(request, s.ana, {
                groupId: s.group.id,
                name: `Inversión ${String(index)}`,
            });
            expect(created.status).toBe(201);
        }
        await open(page, s.ana, "/inversiones");
        await expect(cards(page)).toHaveCount(20);
        await page
            .getByRole("button", { name: /Siguiente|2/ })
            .first()
            .click();
        await expect(page).toHaveURL(/pagina=2/);
        await expect(cards(page)).toHaveCount(5);
    });
});

test.describe("cierre de la tabla R → aserción", () => {
    test("R18: tras el abono el saldo recibe el flash y luego lo pierde, la barra crece con transición y la insignia cambia de color al pagarse", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await anaLoan(s, 10_000, "Flash");
        await open(page, s.luis, `/prestamos/${id}`);
        const badge = page.getByTestId("status-badge").first();
        const colors = (target: typeof badge) => target.evaluate((node) => getComputedStyle(node).backgroundColor);
        const activeColor = await colors(badge);
        const fill = page.locator("zx-progress-bar .zx-bar-fill").first();
        expect(await fill.evaluate((node) => getComputedStyle(node).transitionProperty)).toContain("width");
        const widthBefore = await fill.evaluate((node) => node.getBoundingClientRect().width);
        await page.getByTestId("open-pay").click();
        await page.getByLabel("Monto del abono").fill("40.00");
        await page.getByTestId("pay-confirm").click();
        await expect(page.getByTestId("detail-remaining")).toHaveClass(/zx-value-flash/);
        await expect(page.getByTestId("detail-remaining")).not.toHaveClass(/zx-value-flash/);
        await expect(page.getByTestId("detail-remaining")).toContainText("$60.00");
        await expect
            .poll(() => fill.evaluate((node) => node.getBoundingClientRect().width))
            .toBeGreaterThan(widthBefore);
        await page.getByTestId("open-pay").click();
        await page.getByTestId("pay-all").click();
        await page.getByTestId("pay-confirm").click();
        await expect(badge).toContainText("Pagado");
        await expect.poll(() => colors(badge)).not.toBe(activeColor);
    });

    test("R18: el panel de rendimiento entra con zx-pane y el diálogo de liquidar atrapa el foco con Tab y Shift+Tab", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const inv = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Panel" });
        const { id } = await anaLoan(s);
        await open(page, s.ana, `/inversiones/${inv.id}`);
        await page.getByTestId("open-return").click();
        await expect(
            page.getByTestId("return-panel").locator("xpath=ancestor::*[contains(@class,'zx-pane')]"),
        ).toHaveCount(1);
        await page.goto(`/prestamos/${id}`);
        await page.getByTestId("liquidate").click();
        const dialog = dialogOf(page);
        await expect(dialog).toBeVisible();
        for (const key of [
            "Tab",
            "Tab",
            "Tab",
            "Tab",
            "Shift+Tab",
            "Shift+Tab",
            "Shift+Tab",
            "Shift+Tab",
            "Shift+Tab",
        ]) {
            await page.keyboard.press(key);
            expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
        }
    });

    test("R19: la paginación y el chip activo (aria-pressed) miden 44 px y la lista de préstamos lleva un solo h1 con zonas aria-live", async ({
        page,
        request,
    }, info) => {
        const chip = { axis: "height", ...desktopMin(info.project.name, 40) } as const;
        const s = await scenario(page, request);
        await seed25Loans(request, s.ana, { groupId: s.group.id, lenderId: s.ana.id, borrowerId: s.luis.id });
        await open(page, s.ana, "/prestamos");
        await expect(rows(page)).toHaveCount(20);
        await expectTouchTarget(page.getByRole("button", { name: /Siguiente|2/ }).first(), chip);
        const active = page.getByRole("button", { name: "Activos", exact: true });
        await expect(active).toHaveAttribute("aria-pressed", "true");
        await expectTouchTarget(active, chip);
        await expect(page.locator("h1")).toHaveCount(1);
        expect(await page.locator("[aria-live='polite']").count()).toBeGreaterThan(0);
    });

    test("R15: al cambiar de hogar con el selector se muestran solo los préstamos del otro hogar", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await anaLoan(s, 10_000, "Del hogar A");
        const other = await s.groups.create("Casa B");
        await s.groups.addMember(other.id, s.luis.id, "MEMBER");
        const second = await createLoanViaApi(request, s.ana, {
            groupId: other.id,
            lenderId: s.ana.id,
            borrowerId: s.luis.id,
            amountInCents: 5000,
            description: "Del hogar B",
        });
        expect(second.status).toBe(201);
        await open(page, s.ana, "/prestamos");
        await selectHousehold(page, s.group.id);
        await expect(page.getByTestId("loan-title")).toContainText("Del hogar A");
        await selectHousehold(page, other.id);
        await expect(page.getByTestId("loan-title")).toContainText("Del hogar B");
        await expect(page.getByText("Del hogar A")).toHaveCount(0);
    });

    test("R19: 44 px de la tarjeta de inversión, Liquidar, los botones de registrar, el segmentado, el botón de rendimiento y la pestaña Aportes", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await anaLoan(s);
        const inv = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Táctil 2" });
        await open(page, s.ana, "/prestamos");
        await expectTouchTarget(page.getByTestId("register"), { axis: "height" });
        await page.goto("/inversiones");
        await expectTouchTarget(page.getByTestId("register"), { axis: "height" });
        await expectTouchTarget(cards(page).first(), { axis: "height" });
        await page.goto(`/prestamos/${id}`);
        await expectTouchTarget(page.getByTestId("liquidate"), { axis: "height" });
        await page.goto(`/inversiones/${inv.id}`);
        await expectTouchTarget(tab(page, "Aportes"), {
            axis: "height",
            ...desktopMin(test.info().project.name, 36),
        });
        await page.getByTestId("open-return").click();
        await expectTouchTarget(page.getByRole("radio", { name: "Ganancia" }), { axis: "height" });
        await expectTouchTarget(page.getByRole("radio", { name: "Pérdida" }), { axis: "height" });
        await expectTouchTarget(page.getByTestId("return-confirm"), { axis: "height" });
    });

    test("R18: --zx-index crece en las seis listas y el total aportado y el acumulado reciben el flash", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await anaLoan(s, 300_000, "Uno");
        await anaLoan(s, 200_000, "Dos");
        await anaLoan(s, 100_000, "Tres");
        expect((await payViaApi(request, s.luis, id, 1000)).status).toBe(201);
        expect((await payViaApi(request, s.luis, id, 2000)).status).toBe(201);
        const inv = await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Escalón" });
        await createInvestmentViaApi(request, s.ana, { groupId: s.group.id, name: "Escalón 2" });
        expect((await contributeViaApi(request, s.luis, inv.id, s.debit.luis.id, 6000)).status).toBe(201);
        expect((await contributeViaApi(request, s.mariana, inv.id, s.debit.mariana.id, 4000)).status).toBe(201);
        expect((await returnViaApi(request, s.ana, inv.id, 5000)).status).toBe(201);
        expect((await returnViaApi(request, s.ana, inv.id, -1000)).status).toBe(201);
        const indices = (locator: ReturnType<Page["locator"]>) =>
            locator.evaluateAll((nodes) =>
                nodes.map((node) => Number((node as HTMLElement).style.getPropertyValue("--zx-index"))),
            );
        const expectGrowing = async (locator: ReturnType<Page["locator"]>, minimum: number) => {
            await expect(locator).not.toHaveCount(0);
            const values = await indices(locator);
            expect(values.length).toBeGreaterThanOrEqual(minimum);
            for (let index = 1; index < values.length; index++) {
                expect(values[index]).toBeGreaterThan(values[index - 1] ?? Number.POSITIVE_INFINITY);
            }
        };
        await open(page, s.ana, "/prestamos");
        await expect(rows(page)).toHaveCount(3);
        await expectGrowing(rows(page).locator("xpath=ancestor::li[contains(@class,'zx-item-in')]"), 3);
        await page.goto("/inversiones");
        await expect(cards(page)).toHaveCount(2);
        await expectGrowing(cards(page).locator("xpath=ancestor::li[contains(@class,'zx-item-in')]"), 2);
        await page.goto(`/prestamos/${id}`);
        await expect(page.getByTestId("payment-row")).toHaveCount(2);
        await expectGrowing(page.getByTestId("payment-row"), 2);
        await page.goto(`/inversiones/${inv.id}`);
        await expect(page.getByTestId("contribution-row")).toHaveCount(2);
        await expectGrowing(page.getByTestId("contribution-row"), 2);
        await expectGrowing(page.getByTestId("member-row"), 2);
        await tab(page, "Rendimientos").click();
        await expect(page.getByTestId("return-row")).toHaveCount(2);
        await expectGrowing(page.getByTestId("return-row"), 2);
        await tab(page, "Aportes").click();
        await page.getByTestId("open-contribute").click();
        await page.getByRole("radio", { name: /Nómina Ana/ }).click();
        await page.getByLabel("Monto del aporte").fill("10.00");
        await page.getByTestId("contribute-confirm").click();
        await expect(page.getByTestId("detail-invested")).toHaveClass(/zx-value-flash/);
        await expect(page.getByTestId("detail-invested")).toContainText("$110.00");
        await page.getByTestId("open-return").click();
        await page.getByLabel("Monto", { exact: true }).fill("7.00");
        await page.getByTestId("return-confirm").click();
        await expect(page.getByTestId("detail-returns").getByTestId("return-amount")).toHaveClass(/zx-value-flash/);
        await expect(page.getByTestId("detail-returns")).toContainText("+$47.00");
    });

    test("R16: ninguna petición a balances ni a deudas sale desde la lista, el alta y el detalle de préstamos", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        const { id } = await anaLoan(s);
        await signIn(page, s.luis);
        const forbidden: string[] = [];
        page.on("request", (req) => {
            const { pathname } = new URL(req.url());
            if (/\/(balances?|deudas)(\/|$)/.test(pathname)) {
                forbidden.push(pathname);
            }
        });
        for (const url of ["/prestamos", "/prestamos/nuevo", `/prestamos/${id}`]) {
            await page.goto(url);
            await expect(page.locator("h1")).toBeVisible();
            await page.waitForLoadState("networkidle");
        }
        expect(forbidden).toEqual([]);
    });
});
