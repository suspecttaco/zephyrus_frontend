import { TestBed } from "@angular/core/testing";
import { formatMoney, ModalOutcome } from "@app/shared";
import { BulkCollectDialogComponent } from "./bulk-collect-dialog.component";
import {
    accounts,
    CARD_ID,
    CASH_ID,
    collectionResult,
    DEBIT_ID,
    DEBT_ACTIVE,
    DEBT_PARTIAL,
    DEBT_PURCHASE,
    emptyReceivable,
    onlyCardAccounts,
    receivable,
    receivableDebt,
    SNAPSHOT_ALL,
    SNAPSHOT_DEBIT,
    SOFIA_ID,
    twoAccounts,
} from "./people-fixtures";
import {
    button,
    byId,
    fill,
    openDialog,
    resetBody,
    serve,
    text,
    toastMessages,
    type ErrorDetail,
    type Router_,
} from "./people-testing";
import type { ContactReceivable } from "./people-model";

afterEach(resetBody);

const POR_COBRAR = `/contactos/${SOFIA_ID}/por-cobrar`;
const COBROS = `/contactos/${SOFIA_ID}/cobros`;

const ALL = [
    { debtId: DEBT_ACTIVE, amountInCents: 50_000 },
    { debtId: DEBT_PARTIAL, amountInCents: 39_000 },
    { debtId: DEBT_PURCHASE, amountInCents: 20_000 },
];

function routes(view: () => ContactReceivable, post?: () => ReturnType<Router_>): Router_ {
    return (request) => {
        if (request.request.url.endsWith("/por-cobrar")) {
            return { body: view() };
        }
        if (request.request.method === "POST") {
            return post?.() ?? { body: collectionResult(ALL), status: 201 };
        }
        return undefined;
    };
}

function open(
    view: ContactReceivable = twoAccounts(),
    params: Record<string, string> = {},
    route?: Router_,
    world?: Parameters<typeof openDialog>[4],
) {
    return openDialog(BulkCollectDialogComponent, { id: SOFIA_ID, ...params }, {}, route ?? routes(() => view), world);
}

type Env = Awaited<ReturnType<typeof open>>;

const amountInput = (env: Env) => env.el.querySelector<HTMLInputElement>("zx-money-field input");
const amount = (env: Env) => amountInput(env)?.value;
const checked = (env: Env, root: string) => text(env.el.querySelector(`${root} [role='radio'][aria-checked='true']`));
const scopeRadios = (env: Env) => [...env.el.querySelectorAll<HTMLElement>("zx-bulk-collect-scope [role='radio']")];
const accountRadios = (env: Env) => [...env.el.querySelectorAll<HTMLElement>("zx-account-picker [role='radio']")];
const summaryText = (env: Env) => text(byId(env, "preview-summary"));
const notice = (env: Env) => text(byId(env, "collect-notice"));
const submitLabel = (env: Env) => text(byId(env, "submit"));
const posts = (list: { method: string }[]) => list.filter((item) => item.method === "POST");

async function pickDebit(env: Env): Promise<void> {
    accountRadios(env)[0].click();
    await serve(env);
}

async function submit(env: Env, route: Router_) {
    byId(env, "submit")?.click();
    return serve(env, route);
}

function conflict(reason: string, extra: Partial<ErrorDetail> = {}) {
    return { fail: 409, code: "conflict", details: [{ field: "snapshot", message: "m", reason, ...extra }] };
}

describe("modal de cobro agrupado: carga", () => {
    it("pide lo cobrable y las cuentas, y titula con el contacto", async () => {
        const env = await open();
        expect(env.seen.map((item) => item.path).sort()).toEqual(["/cuentas", POR_COBRAR].sort());
        expect(text(env.el.querySelector("h2"))).toBe("Cobrar a Sofía Ramírez");
        expect(env.instance.hasUnsavedChanges()).toBe(false);
    });

    it("esqueleto mientras carga", async () => {
        const env = await open(twoAccounts(), {}, () => "hold");
        expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
        expect(byId(env, "submit")).toBeNull();
    });

    it("un error ofrece «Reintentar» y vuelve a pedir", async () => {
        const env = await open(twoAccounts(), {}, (request) =>
            request.request.url.endsWith("/por-cobrar") ? { fail: 500 } : undefined,
        );
        button(env, "Reintentar").click();
        await serve(
            env,
            routes(() => twoAccounts()),
        );
        expect(byId(env, "submit")).not.toBeNull();
    });

    it("404 no ofrece reintento; un id inválido no pide nada", async () => {
        const gone = await open(twoAccounts(), {}, (request) =>
            request.request.url.endsWith("/por-cobrar") ? { fail: 404, code: "not_found" } : undefined,
        );
        expect(text(gone.el)).toContain("No encontramos este contacto");
        expect(text(gone.el)).not.toContain("Reintentar");
        resetBody();
        const bad = await openDialog(BulkCollectDialogComponent, { id: "abc" });
        expect(bad.seen).toHaveLength(0);
        expect(text(bad.el)).toContain("No encontramos este contacto");
    });

    it("sin deudas muestra «No hay nada por cobrar»", async () => {
        const env = await open(emptyReceivable());
        expect(text(env.el)).toContain("No hay nada por cobrar");
        expect(byId(env, "submit")).toBeNull();
    });

    it("sin cuenta de débito o efectivo no hay formulario y se ofrece agregar una", async () => {
        const env = await open(twoAccounts(), {}, undefined, { accounts: onlyCardAccounts() });
        expect(text(byId(env, "no-eligible"))).toContain(
            "Para registrar un cobro necesitas una cuenta de débito o de efectivo.",
        );
        expect(text(byId(env, "add-account"))).toBe("Agregar una cuenta");
        expect(env.el.querySelector("form")).toBeNull();
    });
});

describe("modal de cobro agrupado: formulario", () => {
    it("ofrece todas y cada cuenta con su saldo, y propone lo exigible", async () => {
        const env = await open();
        expect(scopeRadios(env).map((radio) => text(radio))).toEqual([
            `Todas las cuentas ${formatMoney(149_000)}`,
            `Nómina BBVA ${formatMoney(89_000)}`,
            `Tarjeta Oro ${formatMoney(60_000)}`,
        ]);
        expect(checked(env, "zx-bulk-collect-scope")).toContain("Todas las cuentas");
        expect(amount(env)).toBe("1090.00");
        expect(submitLabel(env)).toBe(`Cobrar ${formatMoney(109_000)}`);
        expect(text(byId(env, "shortcut-due"))).toBe(`Lo exigible hoy (${formatMoney(109_000)})`);
        expect(text(byId(env, "shortcut-all"))).toBe(`Todo (${formatMoney(149_000)})`);
    });

    it("con una sola cuenta no hay selector; sin parte futura no hay atajo de exigible", async () => {
        const env = await open(receivable());
        expect(env.el.querySelector("zx-bulk-collect-scope")).toBeNull();
        expect(byId(env, "shortcut-due")).toBeNull();
    });

    it("el alcance del botón de entrada llega preseleccionado; uno desconocido cae en «Todas»", async () => {
        const card = await open(twoAccounts(), { cuenta: CARD_ID });
        expect(checked(card, "zx-bulk-collect-scope")).toContain("Tarjeta Oro");
        expect(amount(card)).toBe("200.00");
        expect(card.instance.hasUnsavedChanges()).toBe(false);
        resetBody();
        const unknown = await open(twoAccounts(), { cuenta: CASH_ID });
        expect(checked(unknown, "zx-bulk-collect-scope")).toContain("Todas las cuentas");
    });

    it("cambiar de alcance repone el monto propuesto, los atajos y el reparto y cuenta como cambio", async () => {
        const env = await open();
        fill(env, "Monto del cobro", "5");
        scopeRadios(env)[2].click();
        await serve(env);
        expect(amount(env)).toBe("200.00");
        expect(text(byId(env, "shortcut-all"))).toBe(`Todo (${formatMoney(60_000)})`);
        expect(summaryText(env)).toBe("Recibe dinero 1 deuda; 0 quedan saldadas");
        expect(env.instance.hasUnsavedChanges()).toBe(true);
        scopeRadios(env)[0].click();
        await serve(env);
        expect(env.instance.hasUnsavedChanges()).toBe(false);
    });

    it("sin nada exigible propone el saldo y avisa que sería un adelanto", async () => {
        const view = receivable({
            dueNowInCents: 0,
            byAccount: [{ ...receivable().byAccount[0], dueNowInCents: 0 }],
            debts: receivable().debts.map((debt) => ({ ...debt, dueNowInCents: 0 })),
        });
        const env = await open(view);
        expect(amount(env)).toBe("890.00");
        expect(text(env.el)).toContain("Hoy no hay nada exigible: sería un adelanto.");
        expect(byId(env, "shortcut-due")).toBeNull();
    });

    it("los atajos ponen el monto y el elegido no se sobrescribe", async () => {
        const env = await open();
        byId(env, "shortcut-all")?.click();
        await serve(env);
        expect(amount(env)).toBe("1490.00");
        byId(env, "shortcut-due")?.click();
        await serve(env);
        expect(amount(env)).toBe("1090.00");
        expect(env.instance.hasUnsavedChanges()).toBe(false);
        fill(env, "Monto del cobro", "12");
        expect(env.instance.hasUnsavedChanges()).toBe(true);
    });

    it("solo cuentas de débito y efectivo; sin preselección si hay varias y no es la del alcance", async () => {
        const env = await open();
        expect(accountRadios(env)).toHaveLength(2);
        expect(text(env.el.querySelector("zx-account-picker"))).not.toContain("Tarjeta Oro");
        expect(checked(env, "zx-account-picker")).toBe("");
        scopeRadios(env)[1].click();
        await serve(env);
        expect(checked(env, "zx-account-picker")).toContain("Nómina BBVA");
        expect(env.instance.hasUnsavedChanges()).toBe(true);
    });

    it("con una sola cuenta de débito o efectivo queda preseleccionada", async () => {
        const env = await open(twoAccounts(), {}, undefined, {
            accounts: accounts().filter((item) => item.id !== DEBIT_ID),
        });
        expect(checked(env, "zx-account-picker")).toContain("Efectivo");
        expect(env.instance.hasUnsavedChanges()).toBe(false);
    });

    it("nota y cuenta elegida cuentan como cambios", async () => {
        const env = await open();
        await pickDebit(env);
        expect(env.instance.hasUnsavedChanges()).toBe(true);
        resetBody();
        const other = await open();
        fill(other, "Nota", "x");
        expect(other.instance.hasUnsavedChanges()).toBe(true);
    });

    it("valida monto, tope del saldo, cuenta y nota, y lleva el foco al primer inválido", async () => {
        const env = await open();
        fill(env, "Monto del cobro", "0");
        const seen = await submit(
            env,
            routes(() => twoAccounts()),
        );
        expect(posts(seen)).toHaveLength(0);
        expect(text(env.el)).toContain("Escribe un monto mayor a cero.");
        expect(document.activeElement).toBe(amountInput(env));
        expect(submitLabel(env)).toBe("Cobrar");
        fill(env, "Monto del cobro", "1500");
        expect(text(env.el)).toContain(`El cobro no puede superar lo pendiente: ${formatMoney(149_000)}.`);
        expect(byId(env, "preview-summary")).toBeNull();
        fill(env, "Monto del cobro", "10");
        await submit(
            env,
            routes(() => twoAccounts()),
        );
        expect(text(env.el)).toContain("Elige la cuenta donde entra el dinero.");
        expect(document.activeElement).toBe(accountRadios(env)[0]);
        await pickDebit(env);
        fill(env, "Nota", "x".repeat(501));
        const more = await submit(
            env,
            routes(() => twoAccounts()),
        );
        expect(posts(more)).toHaveLength(0);
        expect(text(env.el)).toContain("La nota admite hasta 500 caracteres.");
    });
});

describe("modal de cobro agrupado: reparto y tope", () => {
    it("muestra concepto, cuenta de origen, vencida y cómo queda cada deuda", async () => {
        const env = await open();
        expect(summaryText(env)).toBe("Reciben dinero 3 deudas; 2 quedan saldadas");
        const rows = [...(byId(env, "preview-rows")?.querySelectorAll("li") ?? [])].map((row) => text(row));
        expect(rows[0]).toContain("Cena de cumpleaños");
        expect(rows[0]).toContain("Vencida");
        expect(rows[0]).toContain(`${formatMoney(50_000)} de ${formatMoney(50_000)}`);
        expect(rows[0]).toContain("Queda saldada");
        expect(rows[2]).toContain("Tarjeta Oro");
        expect(rows[2]).toContain(`Quedan ${formatMoney(40_000)}`);
        scopeRadios(env)[1].click();
        await serve(env);
        expect(byId(env, "preview-account")).toBeNull();
    });

    it("muestra 5 y «Ver las N» despliega el resto; «Ver menos» lo pliega", async () => {
        const debts = Array.from({ length: 7 }, (_, index) =>
            receivableDebt({ debtId: `d${String(index)}`, remainingInCents: 100, dueNowInCents: 100 }),
        );
        const env = await open(
            receivable({
                remainingInCents: 700,
                dueNowInCents: 700,
                count: 7,
                byAccount: [{ ...receivable().byAccount[0], remainingInCents: 700, dueNowInCents: 700, count: 7 }],
                debts,
            }),
        );
        const rows = () => env.el.querySelectorAll("zx-bulk-collect-preview li").length;
        expect(rows()).toBe(5);
        expect(text(byId(env, "preview-toggle"))).toBe("Ver las 7");
        byId(env, "preview-toggle")?.click();
        await serve(env);
        expect(rows()).toBe(7);
        expect(byId(env, "preview-rest")?.parentElement?.classList.contains("zx-reveal")).toBe(true);
        expect(text(byId(env, "preview-toggle"))).toBe("Ver menos");
        byId(env, "preview-toggle")?.click();
        await serve(env);
        expect(rows()).toBe(5);
    });

    const many = () => {
        const debts = Array.from({ length: 101 }, (_, index) =>
            receivableDebt({ debtId: `d${String(index)}`, remainingInCents: 100, dueNowInCents: 100 }),
        );
        const total = 10_100;
        return receivable({
            remainingInCents: total,
            dueNowInCents: total,
            count: 101,
            byAccount: [{ ...receivable().byAccount[0], remainingInCents: total, dueNowInCents: total, count: 101 }],
            debts,
        });
    };

    it("más de 100 deudas con dinero: lo dice, bloquea el envío y ofrece el mayor monto que cabe", async () => {
        const env = await open(many());
        await pickDebit(env);
        expect(text(byId(env, "too-many"))).toContain(
            "Un cobro admite hasta 100 deudas. Cobra por cuenta o un monto menor.",
        );
        expect(byId(env, "submit")?.getAttribute("aria-disabled")).toBe("true");
        const seen = await submit(env, routes(many));
        expect(posts(seen)).toHaveLength(0);
        expect(text(byId(env, "shortcut-fit"))).toBe(`Cobrar ${formatMoney(10_000)} (100 deudas)`);
        byId(env, "shortcut-fit")?.click();
        await serve(env);
        expect(amount(env)).toBe("100.00");
        expect(byId(env, "too-many")).toBeNull();
    });
});

describe("modal de cobro agrupado: envío", () => {
    it("envía el alcance global sin creditorAccountId ni nota vacía, con clave, y avisa el resultado", async () => {
        let done = false;
        const env = await open();
        await pickDebit(env);
        const route = routes(
            () => (done ? receivable({ remainingInCents: 40_000 }) : twoAccounts()),
            () => {
                done = true;
                return { body: collectionResult(ALL), status: 201 };
            },
        );
        const seen = await submit(env, route);
        const post = posts(seen)[0] as (typeof seen)[number];
        expect(post.path).toBe(COBROS);
        expect(post.body).toEqual({ accountId: DEBIT_ID, amountInCents: 109_000, snapshot: SNAPSHOT_ALL });
        expect(post.key).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
        expect(seen.findIndex((item) => item.path === POR_COBRAR)).toBeGreaterThan(seen.indexOf(post));
        expect(env.complete).toHaveBeenCalledWith({ type: "contact-debts-collected", id: SOFIA_ID });
        expect(toastMessages()).toContain(
            `Cobraste ${formatMoney(109_000)} de 3 deudas. Quedan ${formatMoney(40_000)}.`,
        );
    });

    it("de una cuenta envía su snapshot, creditorAccountId y la nota recortada", async () => {
        const env = await open(twoAccounts(), { cuenta: DEBIT_ID });
        fill(env, "Nota", "  efectivo  ");
        const seen = await submit(
            env,
            routes(() => emptyReceivable(), undefined),
        );
        expect(posts(seen)).toHaveLength(1);
        expect((posts(seen)[0] as (typeof seen)[number]).body).toEqual({
            accountId: DEBIT_ID,
            amountInCents: 89_000,
            snapshot: SNAPSHOT_DEBIT,
            creditorAccountId: DEBIT_ID,
            note: "efectivo",
        });
        expect(toastMessages()[0]).toContain("No te debe nada.");
    });

    it("si la recarga falla se omite lo pendiente y si el reparto difiere lo dice", async () => {
        const env = await open();
        await pickDebit(env);
        await submit(env, (request) =>
            request.request.method === "POST"
                ? { body: collectionResult([{ debtId: DEBT_ACTIVE, amountInCents: 109_000 }]), status: 201 }
                : request.request.url.endsWith("/por-cobrar")
                  ? { fail: 500 }
                  : undefined,
        );
        expect(toastMessages()).toContain(
            `Cobraste ${formatMoney(109_000)} de 1 deuda. El reparto cambió respecto a la vista previa: revisa las deudas.`,
        );
    });

    it("un solo envío en vuelo", async () => {
        const env = await open();
        await pickDebit(env);
        byId(env, "submit")?.click();
        byId(env, "submit")?.click();
        const seen = await serve(env, (request) => (request.request.method === "POST" ? "hold" : undefined));
        expect(posts(seen)).toHaveLength(1);
        expect(byId(env, "submit")?.getAttribute("aria-busy")).toBe("true");
        expect(text(byId(env, "submit"))).toContain("Cobrando…");
    });

    it("cerrado el modal en vuelo, el éxito avisa igual a la vista de origen", async () => {
        const env = await open();
        await pickDebit(env);
        const events: string[] = [];
        TestBed.inject(ModalOutcome).events.subscribe((event) => events.push(event.type));
        byId(env, "submit")?.click();
        await serve(env, (request) => (request.request.method === "POST" ? "hold" : undefined));
        env.fixture.destroy();
        env.held[0].flush(collectionResult(ALL), { status: 201, statusText: "ok" });
        await new Promise((resolve) => setTimeout(resolve, 0));
        env.http
            .match(() => true)
            .forEach((request) => {
                request.flush(emptyReceivable());
            });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(events).toEqual(["contact-debts-collected"]);
        expect(env.complete).not.toHaveBeenCalled();
    });

    async function holdReread() {
        const env = await open();
        await pickDebit(env);
        fill(env, "Monto del cobro", "600");
        byId(env, "submit")?.click();
        await serve(env, (request) => (request.request.url.endsWith("/por-cobrar") ? "hold" : undefined));
        const release = async () => {
            env.held[0].flush(twoAccounts());
            await new Promise((resolve) => setTimeout(resolve, 0));
        };
        const sent = () => env.http.match((request) => request.method === "POST");
        return { env, release, sent };
    }

    it("destruido el modal durante la relectura no envía el cobro", async () => {
        const { env, release, sent } = await holdReread();
        env.fixture.destroy();
        await release();
        expect(sent()).toHaveLength(0);
    });

    it("cerrándose el modal durante la relectura no envía el cobro", async () => {
        const { env, release, sent } = await holdReread();
        env.session.closing.set(true);
        await release();
        expect(sent()).toHaveLength(0);
    });

    it.each([
        ["confirma salir", true, 0],
        ["decide seguir", false, 1],
    ])("con la pregunta de descarte abierta durante la relectura espera: si %s", async (_, leave, expected) => {
        const { env, release, sent } = await holdReread();
        let answer: (value: boolean) => void = () => undefined;
        env.session.leaveDecision = new Promise<boolean>((resolve) => {
            answer = resolve;
        });
        await release();
        expect(sent()).toHaveLength(0);
        answer(leave);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(sent()).toHaveLength(expected);
    });

    it("si se edita un campo durante la relectura no envía y pide confirmar de nuevo", async () => {
        const { env, release, sent } = await holdReread();
        fill(env, "Monto del cobro", "700");
        await release();
        env.fixture.detectChanges();
        expect(sent()).toHaveLength(0);
        expect(notice(env)).toContain("El reparto cambió. Revísalo y confirma de nuevo.");
        expect(amount(env)).toBe("700");
    });

    it.each([
        [
            "resultado desconocido",
            500,
            "internal_server_error",
            "No pudimos confirmar si se registró el cobro. Revisa las deudas antes de volver a intentarlo.",
        ],
        ["rechazo", 409, "conflict", "No se pudo registrar el cobro: los datos cambiaron."],
    ])("cerrado con el POST en vuelo, un %s avisa y refresca el origen", async (_, status, code, message) => {
        const env = await open();
        await pickDebit(env);
        const events: string[] = [];
        TestBed.inject(ModalOutcome).events.subscribe((event) => events.push(event.type));
        byId(env, "submit")?.click();
        await serve(env, (request) => (request.request.method === "POST" ? "hold" : undefined));
        env.fixture.destroy();
        env.held[0].flush({ error: { code, message: "m" } }, { status, statusText: "e" });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(toastMessages()).toContain(message);
        expect(events).toEqual(["contact-collection-failed"]);
    });

    it("un monto parcial relee lo cobrable antes de enviar; si el reparto cambió no envía", async () => {
        const env = await open();
        await pickDebit(env);
        fill(env, "Monto del cobro", "600");
        const swapped = twoAccounts();
        swapped.debts.reverse();
        const seen = await submit(
            env,
            routes(() => swapped),
        );
        expect(seen.map((item) => item.path)).toEqual([POR_COBRAR]);
        expect(notice(env)).toContain("El reparto cambió. Revísalo y confirma de nuevo.");
        expect(byId(env, "collect-notice")?.getAttribute("aria-live")).toBe("polite");
        expect(byId(env, "collect-notice")?.querySelector(".zx-pane zx-alert")).not.toBeNull();
        expect(amount(env)).toBe("600");
        expect(summaryText(env)).toBe("Reciben dinero 3 deudas; 1 queda saldada");
        const again = await submit(
            env,
            routes(() => swapped),
        );
        expect(again.map((item) => item.path).slice(0, 2)).toEqual([POR_COBRAR, COBROS]);
    });

    it("un monto parcial tampoco se envía si cambió el snapshot o si la relectura falla", async () => {
        const env = await open();
        await pickDebit(env);
        fill(env, "Monto del cobro", "600");
        const failed = await submit(env, (request) =>
            request.request.url.endsWith("/por-cobrar") ? { fail: 500 } : undefined,
        );
        expect(posts(failed)).toHaveLength(0);
        expect(notice(env)).toContain("Algo salió mal de nuestro lado.");
        const changed = await submit(
            env,
            routes(() => twoAccounts({ snapshot: "d".repeat(64) })),
        );
        expect(posts(changed)).toHaveLength(0);
        expect(notice(env)).toContain("El reparto cambió.");
    });

    it("el monto exigible o el total no releen antes de enviar", async () => {
        const env = await open();
        await pickDebit(env);
        byId(env, "shortcut-all")?.click();
        await serve(env);
        const seen = await submit(
            env,
            routes(() => twoAccounts()),
        );
        expect(seen[0]?.method).toBe("POST");
    });

    it("debts_changed recarga, conserva cuenta y nota y repone el monto propuesto sin reenviar", async () => {
        const env = await open();
        await pickDebit(env);
        fill(env, "Nota", "hola");
        const changed = twoAccounts({ dueNowInCents: 119_000 });
        const seen = await submit(
            env,
            routes(
                () => changed,
                () => conflict("debts_changed"),
            ),
        );
        expect(posts(seen)).toHaveLength(1);
        expect(notice(env)).toContain("Las deudas cambiaron. Revisa el monto y confirma de nuevo.");
        expect(amount(env)).toBe("1190.00");
        expect(checked(env, "zx-account-picker")).toContain("Nómina BBVA");
        expect(env.el.querySelector<HTMLInputElement>("zx-text-field input")?.value).toBe("hola");
        expect(env.complete).not.toHaveBeenCalled();
    });

    it("debts_changed conserva un monto propio", async () => {
        const env = await open();
        await pickDebit(env);
        fill(env, "Monto del cobro", "600");
        await submit(
            env,
            routes(
                () => twoAccounts(),
                () => conflict("debts_changed"),
            ),
        );
        expect(amount(env)).toBe("600");
    });

    it("nothing_to_collect recarga, pasa a «Todas» y sin deudas al vacío", async () => {
        const env = await open(twoAccounts(), { cuenta: DEBIT_ID });
        await submit(
            env,
            routes(
                () => twoAccounts(),
                () => conflict("nothing_to_collect"),
            ),
        );
        expect(notice(env)).toContain("Ya no hay nada por cobrar en esa selección.");
        expect(checked(env, "zx-bulk-collect-scope")).toContain("Todas las cuentas");
        resetBody();
        const empty = await open(twoAccounts(), { cuenta: DEBIT_ID });
        await submit(
            empty,
            routes(
                () => emptyReceivable(),
                () => conflict("nothing_to_collect"),
            ),
        );
        expect(text(empty.el)).toContain("No hay nada por cobrar");
    });

    it("amount_exceeds_balance recarga y marca el monto con el saldo nuevo", async () => {
        const env = await open();
        await pickDebit(env);
        await submit(
            env,
            routes(
                () => twoAccounts({ remainingInCents: 100_000, dueNowInCents: 100_000 }),
                () => conflict("amount_exceeds_balance"),
            ),
        );
        expect(amount(env)).toBe("1090.00");
        expect(text(env.el)).toContain(`El cobro no puede superar lo pendiente: ${formatMoney(100_000)}.`);
    });

    it("too_many_debts usa el límite recibido", async () => {
        const env = await open();
        await pickDebit(env);
        await submit(
            env,
            routes(
                () => twoAccounts(),
                () => conflict("too_many_debts", { limit: 2 }),
            ),
        );
        expect(text(byId(env, "too-many"))).toContain("Un cobro admite hasta 2 deudas.");
    });

    it.each([
        [
            "limit_reached",
            { fail: 409, code: "limit_reached" },
            "Una de las deudas llegó al máximo de cobros: no se cobró nada. Cobra las demás por cuenta.",
        ],
        ["429 por cupo", { fail: 429, code: "write_quota_exceeded" }, "máximo de cambios de hoy"],
        ["429 por frecuencia", { fail: 429, code: "too_many_requests" }, "Demasiados intentos."],
        ["403", { fail: 403, code: "forbidden" }, "Tu rol no permite esta acción."],
        ["404", { fail: 404, code: "not_found" }, "Alguno de los datos ya no existe."],
        [
            "422",
            { fail: 422, code: "unprocessable_entity" },
            "El cobro debe entrar a una cuenta de débito o de efectivo.",
        ],
        ["409 sin razón", { fail: 409, code: "conflict" }, "No se pudo registrar el cobro: los datos cambiaron."],
    ])("%s se muestra sin cerrar el modal", async (_, reply, message) => {
        const env = await open();
        await pickDebit(env);
        await submit(env, (request) =>
            request.request.method === "POST" ? reply : routes(() => twoAccounts())(request),
        );
        expect(notice(env)).toContain(message);
        expect(env.complete).not.toHaveBeenCalled();
        expect(byId(env, "submit")?.getAttribute("aria-busy")).toBeNull();
    });

    it.each([
        ["404", 404, "not_found", [POR_COBRAR, "/cuentas"]],
        ["422", 422, "unprocessable_entity", ["/cuentas"]],
        ["409 sin razón", 409, "conflict", [POR_COBRAR]],
    ])("%s vuelve a pedir lo que cambió", async (_, status, code, paths) => {
        const env = await open();
        await pickDebit(env);
        const seen = await submit(env, (request) =>
            request.request.method === "POST" ? { fail: status, code } : routes(() => twoAccounts())(request),
        );
        expect(
            seen
                .slice(1)
                .map((item) => item.path)
                .sort(),
        ).toEqual([...paths].sort());
    });

    it("un 400 va bajo su campo; uno de snapshot, al aviso general", async () => {
        const env = await open();
        await pickDebit(env);
        const invalid =
            (field: string): Router_ =>
            (request) =>
                request.request.method === "POST"
                    ? { fail: 400, code: "invalid_request", details: [{ field, message: "Invalid format." }] }
                    : undefined;
        await submit(env, invalid("accountId"));
        expect(text(env.el.querySelector("zx-account-picker"))).toContain("Elige la cuenta donde entra el dinero.");
        await submit(env, invalid("snapshot"));
        expect(notice(env)).toContain("Revisa los datos e inténtalo de nuevo.");
    });

    it.each([
        ["sin red", 0],
        ["5xx", 500],
    ])("%s: avisa sin recargar y reintentar repite cuerpo y clave; un 200 es éxito", async (_, status) => {
        const env = await open();
        await pickDebit(env);
        fill(env, "Monto del cobro", "600");
        const first = await submit(env, (request) =>
            request.request.method === "POST" ? { fail: status } : routes(() => twoAccounts())(request),
        );
        expect(first.map((item) => item.path)).toEqual([POR_COBRAR, COBROS]);
        expect(notice(env)).toContain("No pudimos confirmar si se registró.");
        const second = await submit(env, (request) =>
            request.request.method === "POST"
                ? { body: collectionResult(ALL), status: 200 }
                : routes(() => emptyReceivable())(request),
        );
        expect(second[0]?.method).toBe("POST");
        expect(second[0]?.body).toEqual(first[1]?.body);
        expect(second[0]?.key).toBe(first[1]?.key);
        expect(env.complete).toHaveBeenCalled();
    });

    it("cambiar un campo tras un resultado desconocido genera otra clave", async () => {
        const env = await open();
        await pickDebit(env);
        const unknown: Router_ = (request) => (request.request.method === "POST" ? { fail: 500 } : undefined);
        const first = await submit(env, unknown);
        fill(env, "Nota", "otra");
        const second = await submit(env, unknown);
        expect(second[0]?.key).not.toBe(first[0]?.key);
    });
});
