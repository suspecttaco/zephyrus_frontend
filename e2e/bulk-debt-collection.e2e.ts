import { expect, test, type Page, type Route } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi } from "./support/accounts";
import { contrast } from "./support/contrast";
import { expectTouchTarget } from "./support/geometry";
import { asReader, peopleApi } from "./support/people";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const dlg = (page: Page) => page.getByRole("dialog");
const amount = (page: Page) => dlg(page).getByLabel("Monto del cobro");
const submit = (page: Page) => dlg(page).getByTestId("submit");
const notice = (page: Page) => dlg(page).getByTestId("collect-notice");
const destination = (page: Page, name: string | RegExp) =>
    dlg(page).locator("zx-account-picker").getByRole("radio", { name });
const scopeOption = (page: Page, name: string | RegExp) =>
    dlg(page).locator("zx-bulk-collect-scope").getByRole("radio", { name });
const collectUrl = (id: string) => `/contactos/${id}(modal:contacto/${id}/cobrar)`;
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

interface SeedOptions {
    name?: string;
    concept?: string;
    extraDebts?: number;
}

// Dos deudas exigibles desde débito y efectivo y una compra a meses en tarjeta con una sola cuota cargada.
async function seed(page: Page, request: Request, options: SeedOptions = {}) {
    const user = await registerViaApi(request, newUser("Ana Gómez"));
    const accounts = await accountsApi(request, user);
    const people = await peopleApi(request, user);
    await mockUnreadCount(page, 0);
    const nomina = await accounts.create({ name: "Nómina", type: "DEBIT" });
    await accounts.move(nomina.id, "INCOME", 1_000_000);
    const efectivo = await accounts.create({ name: "Efectivo", type: "CASH" });
    await accounts.move(efectivo.id, "INCOME", 200_000);
    const card = await accounts.create({
        name: "Tarjeta Oro",
        type: "CREDIT",
        creditLimitInCents: 5_000_000,
        cutOffDay: 10,
        paymentDueDays: 20,
    });
    const person = await people.createPerson(options.name ?? "Sofía Ramírez");
    const expense = (accountId: string, concept: string, cents: number) =>
        people.createDebt({
            contactId: person.id,
            concept,
            amountInCents: cents,
            source: { type: "NEW_EXPENSE", accountId, spentInCents: cents, description: concept },
        });
    const cena = await expense(nomina.id, options.concept ?? "Cena", 50_000);
    const taxi = await expense(efectivo.id, "Taxi", 20_000);
    const purchase = await accounts.createInstallment({
        accountId: card.id,
        description: "Pantalla",
        totalAmountInCents: 120_000,
        totalInstallments: 6,
    });
    await people.createDebt({
        contactId: person.id,
        concept: "Pantalla a meses",
        amountInCents: 120_000,
        source: { type: "INSTALLMENT_PURCHASE", installmentPurchaseId: purchase.id },
    });
    for (let index = 0; index < (options.extraDebts ?? 0); index++) {
        await expense(nomina.id, `Extra ${String(index + 1)}`, 1_000);
    }
    return { user, people, person, nomina, efectivo, card, cena, taxi, expense };
}

type Seeded = Awaited<ReturnType<typeof seed>>;

async function open(page: Page, data: Seeded, url = `/contactos/${data.person.id}`) {
    await signIn(page, data.user);
    await page.goto(url);
}

const money = (cents: number) =>
    new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(cents / 100);

async function openCollect(page: Page) {
    await page.getByTestId("collect-all-debts").click();
    await expect(submit(page)).toBeVisible();
}

async function reverseDebts(route: Route) {
    const response = await route.fetch();
    const body = (await response.json()) as { debts: unknown[] };
    body.debts.reverse();
    await route.fulfill({ response, json: body });
}

test.describe("cobro agrupado de un contacto", () => {
    test("totales por cuenta y cobro de lo exigible de todo, sin recargar la página", async ({ page, request }) => {
        const data = await seed(page, request);
        const before = await data.people.receivable(data.person.id);
        expect(before.dueNowInCents).toBeLessThan(before.remainingInCents);
        await open(page, data);
        await expect(page.getByTestId("owes-total")).toHaveText(money(before.remainingInCents));
        await expect(page.getByTestId("owes-count")).toHaveText("3 deudas abiertas");
        await expect(page.getByTestId("by-account").getByRole("listitem")).toHaveCount(3);
        await expect(
            page.getByTestId("by-account").getByRole("link", { name: "Efectivo", exact: true }),
        ).toHaveAttribute("href", `/cuentas/${data.efectivo.id}`);
        await expect(page.getByTestId("collect-account")).toHaveCount(3);
        await page.evaluate(() => {
            (window as unknown as { marca: boolean }).marca = true;
        });

        await openCollect(page);
        await expect(page).toHaveURL(collectUrl(data.person.id));
        await expect(dlg(page).getByRole("heading", { name: "Cobrar a Sofía Ramírez" })).toBeVisible();
        await expect(scopeOption(page, /Todas las cuentas/)).toHaveAttribute("aria-checked", "true");
        await expect(amount(page)).toHaveValue("900.00");
        await expect(dlg(page).getByTestId("preview-summary")).toHaveText("Reciben dinero 3 deudas; 2 quedan saldadas");
        await expect(destination(page, /Tarjeta/)).toHaveCount(0);
        await submit(page).click();
        await expect(dlg(page).getByText("Elige la cuenta donde entra el dinero.")).toBeVisible();
        await destination(page, /Nómina/).click();
        await submit(page).click();

        await expect(
            toast(page, `Cobraste $900.00 de 3 deudas. Quedan ${money(before.remainingInCents - 90_000)}.`),
        ).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL(`/contactos/${data.person.id}`);
        await expect(page.getByTestId("owes-total")).toHaveText("$1,000.00");
        await expect(page.getByTestId("owes-count")).toHaveText("1 deuda abierta");
        await expect(page.getByTestId("collect-account")).toHaveCount(0);
        expect(await page.evaluate(() => (window as unknown as { marca?: boolean }).marca)).toBe(true);
        expect((await data.people.getDebt(data.cena.id)).status).toBe("SETTLED");
        expect((await data.people.getDebt(data.taxi.id)).status).toBe("SETTLED");
    });

    test("cobro de una sola cuenta con el monto cambiado y nota", async ({ page, request }) => {
        const data = await seed(page, request);
        await open(page, data);
        await page.getByRole("link", { name: "Cobrar las deudas de Efectivo" }).click();
        await expect(page).toHaveURL(
            `/contactos/${data.person.id}(modal:contacto/${data.person.id}/cobrar;cuenta=${data.efectivo.id})`,
        );
        await expect(scopeOption(page, /Efectivo/)).toHaveAttribute("aria-checked", "true");
        await expect(destination(page, /Efectivo/)).toHaveAttribute("aria-checked", "true");
        await expect(amount(page)).toHaveValue("200.00");
        await amount(page).fill("150");
        await dlg(page).getByLabel("Nota (opcional)").fill("En efectivo");
        await expect(submit(page)).toHaveText("Cobrar $150.00");
        await submit(page).click();
        await expect(toast(page, "Cobraste $150.00 de 1 deuda.")).toBeVisible();
        expect((await data.people.getDebt(data.taxi.id)).remainingInCents).toBe(5_000);
        expect((await data.people.getDebt(data.cena.id)).remainingInCents).toBe(50_000);
    });

    test("cerrar sin cambios no pregunta; con el alcance cambiado pide confirmar", async ({ page, request }) => {
        const data = await seed(page, request);
        await open(page, data);
        await openCollect(page);
        await dlg(page).getByTestId("cancel").click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await openCollect(page);
        await scopeOption(page, /Nómina/).click();
        await expect(amount(page)).toHaveValue("500.00");
        await dlg(page).getByTestId("cancel").click();
        const confirm = page.getByRole("alertdialog");
        await expect(confirm.getByText("¿Salir sin cobrar?")).toBeVisible();
        await confirm.getByRole("button", { name: "Seguir aquí" }).click();
        await expect(submit(page)).toBeVisible();
        await dlg(page).getByTestId("cancel").click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Salir" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL(`/contactos/${data.person.id}`);
    });

    test("si las deudas cambian con el modal abierto no se cobra hasta confirmar de nuevo", async ({
        page,
        request,
    }) => {
        const data = await seed(page, request);
        await open(page, data);
        await openCollect(page);
        await destination(page, /Nómina/).click();
        await data.expense(data.nomina.id, "Gasolina", 10_000);
        await submit(page).click();
        await expect(notice(page)).toContainText("Las deudas cambiaron. Revisa el monto y confirma de nuevo.");
        await expect(amount(page)).toHaveValue("1000.00");
        await expect(destination(page, /Nómina/)).toHaveAttribute("aria-checked", "true");
        expect((await data.people.receivable(data.person.id)).count).toBe(4);
        expect((await data.people.getDebt(data.cena.id)).remainingInCents).toBe(50_000);
        await submit(page).click();
        await expect(toast(page, "Cobraste $1,000.00 de 4 deudas.")).toBeVisible();
    });

    test("un monto parcial cuyo reparto cambió al releer no se envía sin confirmar de nuevo", async ({
        page,
        request,
    }) => {
        const data = await seed(page, request);
        await open(page, data);
        await openCollect(page);
        await destination(page, /Nómina/).click();
        await amount(page).fill("300");
        const rows = dlg(page).getByTestId("preview-rows").getByRole("listitem");
        await expect(rows).toHaveCount(1);
        await expect(rows.first()).toContainText("Cena");
        let posts = 0;
        page.on("request", (item) => {
            posts += item.method() === "POST" && item.url().endsWith("/cobros") ? 1 : 0;
        });
        await page.route("**/por-cobrar", reverseDebts);
        await submit(page).click();
        await expect(notice(page)).toContainText("El reparto cambió. Revísalo y confirma de nuevo.");
        await expect(rows).toHaveCount(2);
        await expect(rows.first()).toContainText("Pantalla a meses");
        expect(posts).toBe(0);
        await expect(amount(page)).toHaveValue("300");
    });

    test("una respuesta perdida se reintenta con la misma clave y no duplica el cobro", async ({ page, request }) => {
        const data = await seed(page, request);
        const keys: string[] = [];
        let lose = true;
        await page.route("**/contactos/*/cobros", async (route) => {
            keys.push(route.request().headers()["idempotency-key"] ?? "");
            if (lose) {
                lose = false;
                await route.fetch();
                await route.abort();
                return;
            }
            await route.continue();
        });
        await open(page, data);
        await openCollect(page);
        await destination(page, /Nómina/).click();
        await submit(page).click();
        await expect(notice(page)).toContainText("No pudimos confirmar si se registró.");
        await expect(amount(page)).toHaveValue("900.00");
        await submit(page).click();
        await expect(toast(page, "Cobraste $900.00 de 3 deudas.")).toBeVisible();
        expect(keys).toHaveLength(2);
        expect(keys[1]).toBe(keys[0]);
        expect((await data.people.receivable(data.person.id)).remainingInCents).toBe(100_000);
    });

    test("el rol de solo lectura ve los totales sin botones y la URL del cobro lo devuelve al contacto", async ({
        page,
        request,
    }) => {
        const data = await seed(page, request);
        await asReader(page);
        await open(page, data);
        await expect(page.getByTestId("by-account").getByRole("listitem")).toHaveCount(3);
        await expect(page.getByTestId("collect-all-debts")).toHaveCount(0);
        await expect(page.getByTestId("collect-account")).toHaveCount(0);
        await page.goto(collectUrl(data.person.id));
        await expect(toast(page, "Tu rol es de solo lectura: no puedes registrar cobros.")).toBeVisible();
        await expect(page).toHaveURL(`/contactos/${data.person.id}`);
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    for (const dark of [false, true]) {
        test(`geometría, 44 px y contraste AA en tema ${dark ? "oscuro" : "claro"}`, async ({ page, request }) => {
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            const data = await seed(page, request, {
                name: "Maximiliano de la Santísima Trinidad Villaseñor y Echeverría",
                concept: "Supercalifragilisticoespialidosoconceptosinespaciosparaprobarelsaltodelinea",
                extraDebts: 3,
            });
            await page.route("**/por-cobrar", async (route) => {
                const response = await route.fetch();
                const body = (await response.json()) as { debts: { overdue: boolean }[] };
                body.debts.slice(0, 1).forEach((debt) => {
                    debt.overdue = true;
                });
                await route.fulfill({ response, json: body });
            });
            await open(page, data);
            await expect(page.getByTestId("by-account")).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await expectTouchTarget(page.getByTestId("collect-all-debts"));
            await expectTouchTarget(page.getByTestId("collect-account").first());
            await expectTouchTarget(
                page.getByTestId("by-account").getByRole("link", { name: "Efectivo", exact: true }),
                {
                    axis: "height",
                },
            );
            await openCollect(page);
            await destination(page, /Nómina/).click();
            await expectTouchTarget(dlg(page).getByTestId("preview-toggle"), { axis: "height" });
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            expect(
                await dlg(page).evaluate((node) =>
                    [...node.querySelectorAll("*")].every(
                        (child) => child.getBoundingClientRect().right <= node.getBoundingClientRect().right + 1,
                    ),
                ),
            ).toBe(true);
            for (const target of [
                submit(page),
                dlg(page).getByTestId("cancel"),
                dlg(page).getByTestId("shortcut-due"),
                dlg(page).getByTestId("shortcut-all"),
                scopeOption(page, /Efectivo/),
                destination(page, /Nómina/),
            ]) {
                await expectTouchTarget(target, { axis: "height" });
            }
            const overdue = dlg(page).getByTestId("preview-overdue");
            await expect(overdue).toHaveText(/Vencida/);
            const samples = await dlg(page)
                .getByTestId("preview-overdue")
                .or(dlg(page).getByTestId("preview-summary"))
                .or(dlg(page).getByTestId("shortcut-all"))
                .evaluateAll((nodes) =>
                    nodes.map((node) => {
                        let background = "";
                        for (let at: Element | null = node; at; at = at.parentElement) {
                            const value = getComputedStyle(at).backgroundColor;
                            if (!/rgba\(\d+,\s*\d+,\s*\d+,\s*0\)|transparent/.test(value)) {
                                background = value;
                                break;
                            }
                        }
                        return { fg: getComputedStyle(node).color, bg: background };
                    }),
                );
            expect(samples).toHaveLength(3);
            for (const sample of samples) {
                expect(contrast(sample.fg, sample.bg)).toBeGreaterThanOrEqual(4.5);
            }
        });
    }

    for (const reduced of [false, true]) {
        test(`el reparto ${reduced ? "no anima con movimiento reducido" : "entra escalonado"}`, async ({
            page,
            request,
        }) => {
            await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
            const data = await seed(page, request);
            await open(page, data);
            await openCollect(page);
            const row = dlg(page).getByTestId("preview-rows").getByRole("listitem").nth(1);
            await expect(row).toBeVisible();
            const style = await row.evaluate((node) => {
                const computed = getComputedStyle(node);
                return { name: computed.animationName, delay: computed.animationDelay };
            });
            if (reduced) {
                expect(style.name === "none" || style.name === "zx-fade-in").toBe(true);
                expect(style.delay).toBe("0s");
            } else {
                expect(style.name).toBe("zx-toast-in");
                expect(style.delay).not.toBe("0s");
            }
        });
    }
});
