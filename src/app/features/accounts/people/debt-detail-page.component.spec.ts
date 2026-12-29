import { formatMoney } from "@app/shared";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import {
    CARD_ID,
    CASH_ID,
    collection,
    collectionPage,
    creditorCancelled,
    DEBT_ACTIVE,
    DEBT_CREDITOR,
    DEBT_LOAN,
    DEBT_PARTIAL,
    DEBT_PURCHASE,
    DEBT_PURCHASE_CANCELLED,
    DEBT_SETTLED,
    DEBIT_ID,
    debt,
    purchaseDebt,
    settledDebt,
    SOFIA_ID,
    onlyCardAccounts,
} from "./people-fixtures";
import {
    allById,
    button,
    byId,
    fill,
    links,
    open,
    pick,
    resetBody,
    serve,
    text,
    toastMessages,
    type Logged,
    type Router_,
} from "./people-testing";

afterEach(resetBody);

const posts = (seen: Logged[]) => seen.filter((item) => item.method === "POST");

function collecting(reply: ReturnType<Router_>, base: Router_ = () => undefined): Router_ {
    return (request) =>
        request.request.method === "POST" && request.request.url.endsWith("/cobros") ? reply : base(request);
}

describe("detalle de deuda: lectura", () => {
    it("pide la deuda, los cobros y las cuentas en paralelo con sus propias consultas", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        expect(env.seen.map((item) => `${item.method} ${item.path}`).sort()).toEqual([
            "GET /cuentas",
            `GET /deudas-personales/${DEBT_ACTIVE}`,
            `GET /deudas-personales/${DEBT_ACTIVE}/cobros`,
        ]);
        const collections = env.seen.find((item) => item.path.endsWith("/cobros"));
        expect(collections?.params).toEqual({ page: "1", limit: "20" });
    });

    it("muestra concepto, persona enlazada, monto, avance, origen, fechas y el aviso de la protección", async () => {
        const env = await open(`/contactos/deudas/${DEBT_PARTIAL}`);
        expect(text(env.el.querySelector("h1"))).toBe("Despensa compartida");
        expect(byId(env, "detail-person")?.getAttribute("href")).toBe(`/contactos/${SOFIA_ID}`);
        expect(text(byId(env, "detail-amount"))).toContain(formatMoney(50_000));
        expect(text(byId(env, "detail-collected"))).toBe(`Cobrado ${formatMoney(11_000)} de ${formatMoney(50_000)}`);
        expect(text(byId(env, "detail-pending"))).toBe(`Pendiente ${formatMoney(39_000)}`);
        expect(text(byId(env, "detail-origin"))).toBe("Gasto registrado en Nómina BBVA");
        expect(text(byId(env, "detail-date"))).toMatch(/^Fecha: /);
        expect(text(byId(env, "detail-created"))).toMatch(/^Registrada el /);
        expect(byId(env, "detail-account")?.getAttribute("href")).toBe(`/cuentas/${DEBIT_ID}`);
        expect(text(byId(env, "linked-note"))).toContain("protegido mientras exista la deuda");
        expect(env.el.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("22");
    });

    it("calca las secciones del mockup: Resumen de la deuda, Aviso de protección, Acciones e Historial de cobros", async () => {
        const env = await open(`/contactos/deudas/${DEBT_PARTIAL}`);
        const regions = [...env.el.querySelectorAll("section[aria-label]")].map((s) => s.getAttribute("aria-label"));
        expect(regions).toEqual(["Resumen de la deuda", "Aviso de protección", "Acciones", "Historial de cobros"]);
        expect(text(env.el.querySelector("section[aria-label='Acciones'] h2"))).toBe("Acciones");
        expect(text(byId(env, "open-collect"))).toBe("Registrar cobro");
        expect(byId(env, "open-collect")?.className).toContain("rounded-full");
        expect(byId(env, "linked-note")?.querySelector(".material-symbols-outlined")?.textContent).toBe("lock");
        expect(env.el.querySelector("[data-testid='back-to-debts']")?.getAttribute("href")).toBe("/contactos/deudas");
        expect(text(byId(env, "back-to-debts"))).toContain("Volver a deudas");
        expect(env.el.querySelector("[data-testid='back-to-group']")).toBeNull();
    });

    it("mientras carga muestra el esqueleto del detalle y no los bloques", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`, {}, () => "hold");
        expect(env.el.querySelector("zx-people-debts-skeleton")).not.toBeNull();
        expect(byId(env, "detail-amount")).toBeNull();
    });

    it("compra a meses: tabla de cuotas con marcas de texto y «Exigible ahora»", async () => {
        const env = await open(`/contactos/deudas/${DEBT_PURCHASE}`, {}, undefined, { debts: [purchaseDebt()] });
        const rows = allById(env, "installment-row");
        expect(rows).toHaveLength(3);
        expect(text(rows[0]?.querySelector('[data-testid="installment-state"]'))).toContain("Exigible");
        expect(text(rows[1]?.querySelector('[data-testid="installment-state"]'))).toContain("Aún no exigible");
        expect(text(byId(env, "detail-due-now"))).toBe(`Exigible ahora ${formatMoney(20_000)}`);
        expect(text(byId(env, "detail-origin"))).toBe("Compra a meses en Tarjeta Oro");
    });

    it("cobrada por completo, anulada por el acreedor y anulada por cancelar la compra", async () => {
        const settled = await open(`/contactos/deudas/${DEBT_SETTLED}`);
        expect(text(byId(settled, "detail-settled"))).toBe("Cobrada por completo");
        expect(byId(settled, "open-collect")).toBeNull();
        expect(byId(settled, "cancel-debt")).toBeNull();
        resetBody();
        const creditor = await open(`/contactos/deudas/${DEBT_CREDITOR}`);
        expect(text(byId(creditor, "cancel-note"))).toContain(
            "Anulaste esta deuda. El gasto o préstamo registrado sigue en tu cuenta.",
        );
        expect(byId(creditor, "open-collect")).toBeNull();
        resetBody();
        const purchase = await open(`/contactos/deudas/${DEBT_PURCHASE_CANCELLED}`);
        expect(text(byId(purchase, "cancel-note"))).toBe(
            `Se anuló porque se canceló la compra a meses. Habías cobrado ${formatMoney(1_000)}.`,
        );
    });

    it("id inválido no pide nada; 404 y 500 tienen su pantalla y el 500 se reintenta", async () => {
        const bad = await open("/contactos/deudas/abc");
        expect(bad.seen).toHaveLength(0);
        expect(text(bad.el)).toContain("No encontramos esta deuda");
        resetBody();
        const gone = await open("/contactos/deudas/c3000000-0000-4000-8000-0000000000ff");
        expect(text(gone.el)).toContain("No encontramos esta deuda");
        resetBody();
        let first = true;
        const failing = await open(`/contactos/deudas/${DEBT_ACTIVE}`, {}, (request) => {
            if (first && request.request.url.endsWith(DEBT_ACTIVE)) {
                first = false;
                return { fail: 500 };
            }
            return undefined;
        });
        expect(text(failing.el)).toContain("No pudimos cargar la deuda.");
        button(failing, "Reintentar").click();
        await serve(failing);
        expect(text(failing.el.querySelector("h1"))).toBe("Cena de cumpleaños");
    });

    it("los cobros salen con cuenta, nota y hora; una cuenta desconocida dice «Otra cuenta»", async () => {
        const env = await open(`/contactos/deudas/${DEBT_PARTIAL}`, {}, (request) =>
            request.request.url.endsWith("/cobros")
                ? {
                      body: collectionPage([
                          collection({ note: "En efectivo" }),
                          collection({
                              id: "f6000000-0000-4000-8000-000000000002",
                              accountId: CARD_ID.replace("3", "9"),
                              amountInCents: 1_000,
                          }),
                      ]),
                  }
                : undefined,
        );
        const rows = allById(env, "collection-row");
        expect(rows).toHaveLength(2);
        expect(text(rows[0]?.querySelector('[data-testid="collection-account"]'))).toBe("Entró a Nómina BBVA");
        expect(text(rows[0]?.querySelector('[data-testid="collection-note"]'))).toBe("Nota: En efectivo");
        expect(text(rows[0]?.querySelector('[data-testid="collection-when"]'))).toMatch(/\d{1,2}:\d{2}/);
        expect(text(rows[0]?.querySelector('[data-testid="collection-amount"]'))).toContain(formatMoney(10_000));
        expect(text(rows[1]?.querySelector('[data-testid="collection-account"]'))).toBe("Otra cuenta");
    });

    it("sin cobros muestra el vacío y un error en cobros no tumba el resto", async () => {
        const empty = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        expect(text(empty.el)).toContain("Todavía no hay cobros");
        resetBody();
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`, {}, (request) =>
            request.request.url.endsWith("/cobros") ? { fail: 500 } : undefined,
        );
        expect(text(env.el)).toContain("No pudimos cargar los cobros.");
        expect(text(env.el.querySelector("h1"))).toBe("Cena de cumpleaños");
    });

    it("el lector no ve ninguna acción", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`, { role: "READER" });
        expect(byId(env, "open-collect")).toBeNull();
        expect(byId(env, "cancel-debt")).toBeNull();
        expect(links(env).length).toBeGreaterThan(0);
    });

    it("un cobro de cuota en vivo recarga la deuda y los cobros en silencio", async () => {
        const env = await open(`/contactos/deudas/${DEBT_PURCHASE}`, {}, undefined, { debts: [purchaseDebt()] });
        env.realtime.emit(REAL_MESSAGES.installmentCharged);
        await new Promise((resolve) => setTimeout(resolve, 600));
        const seen = await serve(
            env,
            (request) =>
                request.request.url.endsWith(DEBT_PURCHASE)
                    ? { body: purchaseDebt({ dueNowInCents: 40_000 }) }
                    : undefined,
            { debts: [purchaseDebt()] },
        );
        expect(seen.some((item) => item.path === `/deudas-personales/${DEBT_PURCHASE}`)).toBe(true);
        expect(text(byId(env, "detail-due-now"))).toBe(`Exigible ahora ${formatMoney(40_000)}`);
    });
});

describe("detalle de deuda: cobrar", () => {
    const reply = (remaining: number, status: "ACTIVE" | "SETTLED" = "ACTIVE") => ({
        body: {
            debt: debt({
                status,
                collectedInCents: 50_000 - remaining,
                remainingInCents: remaining,
                dueNowInCents: remaining,
            }),
            collection: collection({ debtId: DEBT_ACTIVE, amountInCents: 50_000 - remaining }),
        },
        status: 201,
    });

    it("el panel abre con la cuenta de la deuda preseleccionada y el tope pendiente", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(env, "open-collect")?.click();
        env.fixture.detectChanges();
        const panel = byId(env, "collect-panel");
        expect(panel).not.toBeNull();
        const selected = [...env.el.querySelectorAll('[role="radio"][aria-checked="true"]')].map((item) => text(item));
        expect(selected.some((label) => label.includes("Nómina BBVA"))).toBe(true);
        expect(text(byId(env, "collect-all"))).toBe(`Cobrar todo (${formatMoney(50_000)})`);
        expect(byId(env, "collect-due")).toBeNull();
        expect(panel?.closest(".zx-pane")).not.toBeNull();
    });

    it("«Cobrar lo exigible» solo en compras a meses y rellena el monto", async () => {
        const env = await open(`/contactos/deudas/${DEBT_PURCHASE}`, {}, undefined, { debts: [purchaseDebt()] });
        byId(env, "open-collect")?.click();
        env.fixture.detectChanges();
        expect(text(byId(env, "collect-due"))).toBe(`Cobrar lo exigible (${formatMoney(20_000)})`);
        byId(env, "collect-due")?.click();
        env.fixture.detectChanges();
        expect(env.el.querySelector<HTMLInputElement>('input[inputmode="decimal"]')?.value).toBe("200.00");
    });

    it("un monto mayor a lo pendiente se rechaza sin enviar", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(env, "open-collect")?.click();
        env.fixture.detectChanges();
        fill(env, "Monto del cobro", "501");
        byId(env, "collect-confirm")?.click();
        const seen = await serve(env);
        expect(posts(seen)).toHaveLength(0);
        expect(text(env.el)).toContain(`El cobro no puede superar lo pendiente: ${formatMoney(50_000)}.`);
    });

    it("envía monto, cuenta y nota con clave, actualiza la deuda y avisa lo que queda", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(env, "open-collect")?.click();
        env.fixture.detectChanges();
        fill(env, "Monto del cobro", "200");
        fill(env, "Nota", "  Transferencia  ");
        expect(text(byId(env, "collect-ingress"))).toBe(
            `Se registrará un ingreso de ${formatMoney(20_000)} en Nómina BBVA.`,
        );
        byId(env, "collect-confirm")?.click();
        const seen = await serve(env, collecting(reply(30_000)));
        const sent = posts(seen);
        expect(sent).toHaveLength(1);
        expect(sent[0]?.path).toBe(`/deudas-personales/${DEBT_ACTIVE}/cobros`);
        expect(sent[0]?.body).toEqual({ amountInCents: 20_000, accountId: DEBIT_ID, note: "Transferencia" });
        expect(sent[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
        expect(toastMessages()).toContain(`Cobro registrado. Quedan ${formatMoney(30_000)}.`);
        expect(text(byId(env, "detail-pending"))).toBe(`Pendiente ${formatMoney(30_000)}`);
        expect(seen.some((item) => item.method === "GET" && item.path.endsWith("/cobros"))).toBe(true);
        expect(byId(env, "collect-panel")).toBeNull();
    });

    it("cobrar todo salda la deuda y lo dice", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(env, "open-collect")?.click();
        env.fixture.detectChanges();
        byId(env, "collect-all")?.click();
        env.fixture.detectChanges();
        byId(env, "collect-confirm")?.click();
        const seen = await serve(env, collecting(reply(0, "SETTLED")));
        expect(posts(seen)[0]?.body).toEqual({ amountInCents: 50_000, accountId: DEBIT_ID });
        expect(toastMessages()).toContain("Deuda cobrada por completo.");
        expect(text(byId(env, "detail-settled"))).toBe("Cobrada por completo");
        expect(byId(env, "open-collect")).toBeNull();
    });

    it("dos clics seguidos mandan un solo cobro", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(env, "open-collect")?.click();
        env.fixture.detectChanges();
        fill(env, "Monto del cobro", "100");
        byId(env, "collect-confirm")?.click();
        byId(env, "collect-confirm")?.click();
        const seen = await serve(env, collecting(reply(40_000)));
        expect(posts(seen)).toHaveLength(1);
    });

    it("un resultado desconocido avisa, reintenta con la misma clave y luego usa otra", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(env, "open-collect")?.click();
        env.fixture.detectChanges();
        fill(env, "Monto del cobro", "100");
        byId(env, "collect-confirm")?.click();
        const first = await serve(env, collecting({ fail: 500 }));
        const key = posts(first)[0]?.key;
        expect(text(byId(env, "notice"))).toContain("No pudimos confirmar si se registró");
        byId(env, "collect-confirm")?.click();
        const second = await serve(env, collecting(reply(40_000)));
        expect(posts(second)[0]?.key).toBe(key);
        byId(env, "open-collect")?.click();
        env.fixture.detectChanges();
        fill(env, "Monto del cobro", "100");
        byId(env, "collect-confirm")?.click();
        const third = await serve(env, collecting(reply(30_000)));
        expect(posts(third)[0]?.key).not.toBe(key);
    });

    it("un 409 recarga la deuda y explica lo que cambió: otro estado o saldo distinto", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(env, "open-collect")?.click();
        env.fixture.detectChanges();
        fill(env, "Monto del cobro", "100");
        byId(env, "collect-confirm")?.click();
        const seen = await serve(
            env,
            collecting({ fail: 409, code: "conflict" }, (request) =>
                request.request.url.endsWith(DEBT_ACTIVE)
                    ? { body: creditorCancelled({ id: DEBT_ACTIVE }) }
                    : undefined,
            ),
        );
        expect(seen.some((item) => item.method === "GET" && item.path === `/deudas-personales/${DEBT_ACTIVE}`)).toBe(
            true,
        );
        expect(text(byId(env, "notice"))).toBe("Esta deuda ya cambió a Anulada.");
        expect(byId(env, "open-collect")).toBeNull();
    });

    it("un 409 con el saldo cambiado indica cuánto queda", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(env, "open-collect")?.click();
        env.fixture.detectChanges();
        fill(env, "Monto del cobro", "400");
        byId(env, "collect-confirm")?.click();
        await serve(
            env,
            collecting({ fail: 409, code: "conflict" }, (request) =>
                request.request.url.endsWith(DEBT_ACTIVE)
                    ? { body: debt({ collectedInCents: 30_000, remainingInCents: 20_000, dueNowInCents: 20_000 }) }
                    : undefined,
            ),
        );
        expect(text(byId(env, "notice"))).toBe(`El saldo pendiente cambió: ahora quedan ${formatMoney(20_000)}.`);
    });

    it("una deuda sin cuenta de débito ni efectivo no deja cobrar y lo explica", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`, {}, undefined, { accounts: onlyCardAccounts() });
        byId(env, "open-collect")?.click();
        env.fixture.detectChanges();
        expect(text(byId(env, "no-eligible"))).toContain("necesitas una cuenta de débito o de efectivo");
        expect(byId(env, "collect-confirm")).toBeNull();
    });

    it("la cuenta elegida viaja en el cuerpo", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(env, "open-collect")?.click();
        env.fixture.detectChanges();
        pick(env, "Efectivo");
        fill(env, "Monto del cobro", "100");
        byId(env, "collect-confirm")?.click();
        const seen = await serve(env, collecting(reply(40_000)));
        expect((posts(seen)[0]?.body as { accountId: string }).accountId).toBe(CASH_ID);
    });
});

describe("detalle de deuda: anular", () => {
    const cancelled = debt({ status: "CANCELLED", cancelReason: "CREDITOR", dueNowInCents: 0 });

    function cancelling(reply: ReturnType<Router_>, base: Router_ = () => undefined): Router_ {
        return (request) =>
            request.request.method === "POST" && request.request.url.endsWith("/anular") ? reply : base(request);
    }

    it("solo se ofrece en deudas activas sin cobros y que no son préstamos", async () => {
        const active = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        expect(byId(active, "cancel-debt")).not.toBeNull();
        expect(byId(active, "cancel-explanation")).toBeNull();
        resetBody();
        const partial = await open(`/contactos/deudas/${DEBT_PARTIAL}`);
        expect(byId(partial, "cancel-debt")).toBeNull();
        expect(text(byId(partial, "cancel-explanation"))).toBe("Una deuda con cobros no se puede anular.");
        resetBody();
        const loan = await open(`/contactos/deudas/${DEBT_LOAN}`);
        expect(byId(loan, "cancel-debt")).toBeNull();
        expect(text(byId(loan, "cancel-explanation"))).toBe("Un préstamo en efectivo no se anula: se cobra.");
    });

    it("confirma con diálogo destructivo, manda POST vacío y refleja la anulación", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(env, "cancel-debt")?.click();
        const seen = await serve(env, cancelling({ body: cancelled }));
        const dialog = env.confirmCalls[0] as { destructive: boolean; title: string };
        expect(dialog.destructive).toBe(true);
        expect(dialog.title).toBe("¿Anular esta deuda de Sofía Ramírez?");
        const sent = posts(seen);
        expect(sent).toHaveLength(1);
        expect(sent[0]?.path).toBe(`/deudas-personales/${DEBT_ACTIVE}/anular`);
        expect(sent[0]?.body).toEqual({});
        expect(sent[0]?.key).toBeNull();
        expect(toastMessages()).toContain("Deuda anulada.");
        expect(text(byId(env, "cancel-note"))).toContain("Anulaste esta deuda");
        expect(byId(env, "cancel-debt")).toBeNull();
    });

    it("si se vuelve atrás no se envía nada", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`, { confirm: () => Promise.resolve(false) });
        byId(env, "cancel-debt")?.click();
        const seen = await serve(env, cancelling({ body: cancelled }));
        expect(posts(seen)).toHaveLength(0);
    });

    it("un 409 recarga y explica por eliminación: ya tiene cobros", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(env, "cancel-debt")?.click();
        await serve(
            env,
            cancelling({ fail: 409, code: "conflict" }, (request) =>
                request.request.url.endsWith(DEBT_ACTIVE)
                    ? { body: debt({ collectedInCents: 10_000, remainingInCents: 40_000, dueNowInCents: 40_000 }) }
                    : undefined,
            ),
        );
        expect(text(byId(env, "notice"))).toBe("Una deuda con cobros no se puede anular.");
    });

    it("un 409 por otro estado dice a cuál cambió; un 404 vuelve a la lista", async () => {
        const env = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(env, "cancel-debt")?.click();
        await serve(
            env,
            cancelling({ fail: 409, code: "conflict" }, (request) =>
                request.request.url.endsWith(DEBT_ACTIVE) ? { body: settledDebt({ id: DEBT_ACTIVE }) } : undefined,
            ),
        );
        expect(text(byId(env, "notice"))).toBe("Esta deuda ya cambió a Cobrada.");
        resetBody();
        const gone = await open(`/contactos/deudas/${DEBT_ACTIVE}`);
        byId(gone, "cancel-debt")?.click();
        await serve(gone, cancelling({ fail: 404, code: "not_found" }));
        expect(gone.router.url).toBe("/contactos/deudas");
        expect(toastMessages()).toContain("Esta deuda ya no está disponible.");
    });
});

describe("detalle de deuda: vencimiento (F68 R17-R23)", () => {
    const URL_PATH = `/contactos/deudas/${DEBT_ACTIVE}`;
    const due = (dueDate: string | null) => ({ debts: [debt({ dueDate })] });
    const patches = (seen: Logged[]) => seen.filter((item) => item.method === "PATCH");

    const patching =
        (reply: ReturnType<Router_>): Router_ =>
        (request) =>
            request.request.method === "PATCH" ? reply : undefined;

    async function choose(env: Awaited<ReturnType<typeof open>>, value: string) {
        byId(env, "due-date-edit")?.click();
        await serve(env);
        const input = env.el.querySelector<HTMLInputElement>("[data-testid='due-date-panel'] input");
        if (input === null) {
            throw new Error("Sin campo de fecha");
        }
        input.value = value;
        input.dispatchEvent(new Event("input"));
        await serve(env);
    }

    it("abierta: línea de fecha, «Vencida» y el botón según haya fecha", async () => {
        const empty = await open(URL_PATH, {}, undefined, due(null));
        expect(text(byId(empty, "due-date"))).toBe("Sin fecha de vencimiento");
        expect(text(byId(empty, "due-date-edit"))).toContain("Poner fecha");
        resetBody();
        const late = await open(URL_PATH, {}, undefined, due("2026-12-01"));
        expect(text(byId(late, "due-date"))).toBe("Venció el 1 dic 2026");
        expect(text(byId(late, "overdue-badge"))).toContain("Vencida");
        expect(text(byId(late, "due-date-edit"))).toContain("Cambiar fecha");
    });

    it("saldada sin fecha no muestra nada y con fecha solo la enseña", async () => {
        const none = await open(`/contactos/deudas/${DEBT_SETTLED}`);
        expect(byId(none, "due-date")).toBeNull();
        expect(byId(none, "due-date-edit")).toBeNull();
        resetBody();
        const dated = await open(`/contactos/deudas/${DEBT_SETTLED}`, {}, undefined, {
            debts: [settledDebt({ dueDate: "2026-12-01" })],
        });
        expect(text(byId(dated, "due-date"))).toBe("Vencimiento: 1 dic 2026");
        expect(byId(dated, "overdue-badge")).toBeNull();
        expect(byId(dated, "due-date-edit")).toBeNull();
    });

    it("la cuenta Lectora solo la ve", async () => {
        const env = await open(URL_PATH, { role: "READER" }, undefined, due("2026-12-20"));
        expect(text(byId(env, "due-date"))).toBe("Vence el 20 dic 2026");
        expect(byId(env, "due-date-edit")).toBeNull();
    });

    it("guardar y quitar envían la fecha, avisan y actualizan sin recargar el detalle", async () => {
        const env = await open(URL_PATH, {}, undefined, due(null));
        await choose(env, "2026-12-20");
        byId(env, "due-date-save")?.click();
        const saved = await serve(env, patching({ body: debt({ dueDate: "2026-12-20" }) }));
        expect(saved.map((item) => `${item.method} ${item.path}`)).toEqual([
            `PATCH /deudas-personales/${DEBT_ACTIVE}/vencimiento`,
        ]);
        expect(saved[0]?.body).toEqual({ dueDate: "2026-12-20" });
        expect(toastMessages()).toContain("Fecha guardada.");
        expect(text(byId(env, "due-date"))).toBe("Vence el 20 dic 2026");
        expect(byId(env, "due-date-edit")?.getAttribute("aria-expanded")).toBe("false");
        byId(env, "due-date-edit")?.click();
        await serve(env);
        byId(env, "due-date-remove")?.click();
        const removed = await serve(env, patching({ body: debt({ dueDate: null }) }));
        expect(removed[0]?.body).toEqual({ dueDate: null });
        expect(toastMessages()).toContain("Fecha quitada.");
        expect(text(byId(env, "due-date"))).toBe("Sin fecha de vencimiento");
    });

    it("un doble clic envía una sola vez", async () => {
        const env = await open(URL_PATH, {}, undefined, due(null));
        await choose(env, "2026-12-20");
        byId(env, "due-date-save")?.click();
        byId(env, "due-date-save")?.click();
        const seen = await serve(env, patching("hold"));
        expect(patches(seen)).toHaveLength(1);
    });

    it("el 400 en dueDate se muestra en el campo", async () => {
        const env = await open(URL_PATH, {}, undefined, due(null));
        await choose(env, "2026-12-20");
        byId(env, "due-date-save")?.click();
        await serve(
            env,
            patching({
                fail: 400,
                code: "invalid_request",
                details: [{ field: "dueDate", message: "dueDate must be today or later" }],
            }),
        );
        expect(text(byId(env, "due-date-panel"))).toContain("La fecha debe ser hoy o posterior.");
        expect(text(env.el)).not.toContain("today or later");
    });

    it.each([
        [403, "forbidden", "Tu rol no permite esta acción.", 1],
        [409, "conflict", "Esta deuda ya no admite cambios de fecha.", 1],
        [429, "too_many_requests", "", 0],
        [500, "internal_server_error", "No sabemos si se guardó. Actualizamos la deuda para que lo revises.", 1],
    ])("el %i avisa, recarga si toca y no reintenta", async (status, code, message, reloads) => {
        const env = await open(URL_PATH, {}, undefined, due(null));
        await choose(env, "2026-12-20");
        byId(env, "due-date-save")?.click();
        const seen = await serve(env, patching({ fail: status, code }), due(null));
        expect(patches(seen)).toHaveLength(1);
        expect(seen.filter((item) => item.method === "GET" && item.path.endsWith(DEBT_ACTIVE))).toHaveLength(reloads);
        const notice = text(byId(env, "notice"));
        if (message === "") {
            expect(notice).not.toBe("");
        } else {
            expect(notice).toBe(message);
        }
    });

    it("el 404 avisa y vuelve a la lista", async () => {
        const env = await open(URL_PATH, {}, undefined, due(null));
        await choose(env, "2026-12-20");
        byId(env, "due-date-save")?.click();
        await serve(env, patching({ fail: 404, code: "not_found" }));
        expect(toastMessages()).toContain("Esta deuda ya no está disponible.");
        expect(env.router.url).toBe("/contactos/deudas");
    });
});
