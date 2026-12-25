import { TestBed } from "@angular/core/testing";
import { MemberIdentities } from "@app/core/groups";
import {
    CINEMA_EXPENSE_ID,
    line,
    linePage,
    marianaLines,
    marianaShare,
    MARIANA_ID,
    RENT_EXPENSE_ID,
    settlementLine,
} from "@app/core/balances/balances-fixtures";
import { ANA_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import { query } from "@app/testing/dom";
import { answer, open, type Replies, params, resetBody, settle, text, URLS, type Env } from "./balances-testing";

afterEach(() => {
    vi.restoreAllMocks();
    resetBody();
});

const URL = "/balances/mi-parte";
const REA = "cccccccc-cccc-4ccc-8ccc-cccccccce5f6";
const rowsOf = (env: Env) => [...env.el.querySelectorAll("zx-my-share-line-row")];
const detail = (lines = marianaLines(), patch = {}) => ({ detail: { body: linePage(lines, patch) } });

function choose(env: Env, label: string, value: string) {
    const found = [...env.el.querySelectorAll("label")].find((l) => text(l) === label);
    const select = query(env.el, `#${found?.htmlFor ?? ""}`) as HTMLSelectElement;
    select.value = value;
    select.dispatchEvent(new Event("change"));
}

const openLines = (url: string, replies: Replies = {}) =>
    open({ url, me: MARIANA_ID, name: "Mariana Ruiz" }, { mine: { body: { data: marianaShare() } }, ...replies });

const pending = (env: Env) =>
    env.http.match((r) => r.url === URLS.detail).map((r) => ({ request: r, params: params(r) }));

describe("Mi parte: detalle (R7)", () => {
    it("pide la página 1 con limit 20 y sin filtros, sin from, to ni type", async () => {
        const env = await openLines(URL);
        const [request] = env.seen.detail ?? [];
        expect(params(request)).toEqual({ page: "1", limit: "20" });
    });

    it("cada fila lleva descripción, tipo, fecha, contraparte e importe con signo", async () => {
        const env = await openLines(URL, detail());
        const [rent, cinema] = rowsOf(env);
        expect(text(query(rent, "[data-testid='line-description']"))).toBe("Renta");
        expect(text(rent)).toContain("Gasto");
        expect(text(rent)).toContain("12 dic");
        expect(text(query(rent, "[data-testid='line-sentence']"))).toBe("Le debes a Ana");
        expect(text(query(rent, "[data-testid='line-amount']"))).toBe("-$40.00");
        expect(text(query(cinema, "[data-testid='line-description']"))).toBe("Cine");
        expect(text(query(cinema, "[data-testid='line-sentence']"))).toBe("Le debes a Luis");
        expect(text(query(cinema, "[data-testid='line-amount']"))).toBe("-$15.00");
    });

    it("quien ya no es miembro se muestra como «Miembro ·xxxx», sin el identificador completo", async () => {
        const former = "c0000000-0000-4000-8000-0000000000ff";
        const env = await openLines(URL, detail([line({ direction: "owed_to_me", counterpartyUserId: former })]));
        expect(text(query(rowsOf(env)[0], "[data-testid='line-sentence']"))).toBe("Miembro ·00ff te debe");
        expect(text(query(rowsOf(env)[0], "[data-testid='line-sentence-mobile']"))).toBe("Te debe ·00ff");
        expect(env.el.textContent).not.toContain(former);
    });

    it("en móvil la frase se acorta como en el mockup, sin cambiar la de escritorio", async () => {
        const env = await openLines(
            URL,
            detail([
                line({ direction: "owed_to_me" }),
                line({ direction: "i_owe", counterpartyUserId: LUIS_ID }),
                settlementLine({ direction: "i_owe" }),
                settlementLine({ direction: "owed_to_me", refId: CINEMA_EXPENSE_ID }),
            ]),
        );
        const mobile = rowsOf(env).map((row) => text(query(row, "[data-testid='line-sentence-mobile']")));
        expect(mobile).toEqual(["Te debe Ana", "A Luis", "Te pagó Luis", "Le pagaste a Luis"]);
        const sentence = query(rowsOf(env)[0], "[data-testid='line-sentence']");
        expect(sentence.classList.contains("hidden")).toBe(true);
        expect(sentence.classList.contains("md:block")).toBe(true);
        expect(query(rowsOf(env)[0], "[data-testid='line-sentence-mobile']").classList.contains("md:hidden")).toBe(
            true,
        );
    });

    it("el título se trunca y un texto de 200 caracteres no ensancha la fila", async () => {
        const env = await openLines(URL, detail([line({ description: "x".repeat(200) })]));
        const title = query(rowsOf(env)[0], "[data-testid='line-description']");
        expect(title.classList.contains("truncate")).toBe(true);
        expect(title.parentElement?.classList.contains("min-w-0")).toBe(true);
        expect(query(env.el, "ul[aria-label='Movimientos de tu parte'] > li").classList.contains("min-w-0")).toBe(true);
    });

    it("lo que te deben va con «+» y tono de éxito", async () => {
        const env = await openLines(URL, detail([line({ direction: "owed_to_me", description: "Cena" })]));
        const amount = query(rowsOf(env)[0], "[data-testid='line-amount']");
        expect(text(amount)).toBe("+$40.00");
        expect(amount.className).toContain("text-success");
        expect(text(query(rowsOf(env)[0], "[data-testid='line-sentence']"))).toBe("Ana te debe");
    });

    it("el gasto enlaza a /gastos-grupo/{refId}, el préstamo a /prestamos/{refId} y las demás líneas son texto", async () => {
        const env = await openLines(
            URL,
            detail([line(), settlementLine(), line({ type: "loan", origin: "LOAN", refId: CINEMA_EXPENSE_ID })]),
        );
        const [expense, settlement, loan] = rowsOf(env);
        expect(expense.querySelector("a")?.getAttribute("href")).toBe(`/gastos-grupo/${RENT_EXPENSE_ID}`);
        expect(settlement.querySelector("a")).toBeNull();
        expect(loan.querySelector("a")?.getAttribute("href")).toBe(`/prestamos/${CINEMA_EXPENSE_ID}`);
    });

    it("dos líneas del mismo gasto con distinta contraparte son filas distintas", async () => {
        const env = await openLines(
            URL,
            detail([line({ counterpartyUserId: ANA_ID }), line({ counterpartyUserId: LUIS_ID })]),
        );
        expect(rowsOf(env)).toHaveLength(2);
        expect(rowsOf(env).map((row) => text(query(row, "[data-testid='line-sentence']")))).toEqual([
            "Le debes a Ana",
            "Le debes a Luis",
        ]);
    });

    it("la liquidación sin descripción dice «Pago entre miembros» y se redacta al revés", async () => {
        const env = await openLines(
            URL,
            detail([
                settlementLine({ direction: "i_owe" }),
                settlementLine({ direction: "owed_to_me", refId: CINEMA_EXPENSE_ID }),
            ]),
        );
        const [received, sent] = rowsOf(env);
        expect(text(query(received, "[data-testid='line-description']"))).toBe("Pago entre miembros");
        expect(text(query(received, "[data-testid='line-sentence']"))).toBe("Luis te pagó");
        expect(text(query(sent, "[data-testid='line-sentence']"))).toBe("Le pagaste a Luis");
        expect(text(received)).toContain("Liquidación");
    });

    it("las líneas de pago salen en tono neutro y sin signo, en ambos sentidos", async () => {
        const env = await openLines(
            URL,
            detail([
                settlementLine({ direction: "i_owe", amountInCents: 1500 }),
                settlementLine({ direction: "owed_to_me", amountInCents: 4000, refId: CINEMA_EXPENSE_ID }),
            ]),
        );
        const [received, sent] = rowsOf(env);
        const receivedAmount = query(received, "[data-testid='line-amount']");
        const sentAmount = query(sent, "[data-testid='line-amount']");
        expect(text(receivedAmount)).toBe("$15.00");
        expect(text(sentAmount)).toBe("$40.00");
        for (const amount of [receivedAmount, sentAmount]) {
            expect(amount.className).toContain("text-on-surface");
            expect(amount.className).not.toContain("text-error");
            expect(amount.className).not.toContain("text-success");
        }
    });

    it("una descripción vacía fuera de las liquidaciones usa la etiqueta del tipo", async () => {
        const env = await openLines(URL, detail([line({ description: "", type: "loan_payment", origin: "PAYMENT" })]));
        expect(text(query(rowsOf(env)[0], "[data-testid='line-description']"))).toBe("Abono de préstamo");
    });

    it("el estado va como texto en la línea de meta, sin insignia ni «Lista: …»", async () => {
        const env = await openLines(
            URL,
            detail([
                line({
                    type: "household_debt",
                    origin: "HOUSEHOLD_DEBT",
                    status: "DISPUTED",
                    description: "Reparación",
                }),
                line({
                    type: "loan",
                    origin: "LOAN",
                    status: "PAID",
                    refId: CINEMA_EXPENSE_ID,
                    description: "Préstamo",
                }),
                line({
                    origin: "SHOPPING_LIST",
                    shoppingListName: "Despensa semanal",
                    shoppingListId: "55555555-5555-4555-8555-555555555555",
                    refId: "66666666-6666-4666-8666-666666666666",
                }),
                line({
                    status: "ARCHIVED",
                    type: "loan",
                    origin: "LOAN",
                    refId: "77777777-7777-4777-8777-777777777777",
                }),
            ]),
        );
        const rows = rowsOf(env);
        const meta = (row: Element) => text(query(row, "[data-testid='line-meta']"));
        expect(meta(rows[0])).toMatch(/· En disputa$/);
        expect(meta(rows[1])).toMatch(/· Pagado$/);
        expect(meta(rows[2])).toBe("Gasto · 12 dic");
        expect(meta(rows[3])).toMatch(/· ARCHIVED$/);
        expect(env.el.querySelector("[data-testid='line-status']")).toBeNull();
        expect(env.el.textContent).not.toContain("Lista: Despensa semanal");
    });

    it("un origen o tipo desconocido no rompe la pantalla", async () => {
        const odd = { ...line(), origin: "NUEVO", type: "otro" } as unknown as ReturnType<typeof line>;
        const env = await openLines(URL, detail([odd]));
        expect(rowsOf(env)).toHaveLength(1);
        expect(text(rowsOf(env)[0])).toContain("otro");
        expect(query(rowsOf(env)[0], ".material-symbols-outlined").textContent.trim()).toBe("sell");
    });

    it("las filas entran con la animación escalonada y la lista tiene nombre accesible", async () => {
        const env = await openLines(URL, detail());
        const items = [...env.el.querySelectorAll("ul[aria-label='Movimientos de tu parte'] > li")];
        expect(items.map((li) => li.classList.contains("zx-item-in"))).toEqual([true, true]);
        expect(items.map((li) => (li as HTMLElement).style.getPropertyValue("--zx-index"))).toEqual(["0", "1"]);
    });
});

describe("Mi parte: filtros y URL (R7)", () => {
    it("el origen añade origin a la consulta y a la URL y reinicia la página", async () => {
        const env = await openLines(`${URL}?pagina=2`, detail(marianaLines(), { page: 2, total: 40, totalPages: 2 }));
        choose(env, "Origen", "PAYMENT");
        await settle(env.fixture);
        expect(env.router.url).toBe(`${URL}?origen=PAYMENT`);
        const [after] = pending(env);
        expect(after.params).toEqual({ page: "1", limit: "20", origin: "PAYMENT" });
    });

    it("la dirección añade direction", async () => {
        const env = await openLines(URL);
        choose(env, "Dirección", "owed_to_me");
        await settle(env.fixture);
        expect(env.router.url).toBe(`${URL}?direccion=owed_to_me`);
        expect(pending(env)[0].params).toEqual({ page: "1", limit: "20", direction: "owed_to_me" });
    });

    it("dos contrapartes con el mismo nombre se distinguen por correo en el filtro", async () => {
        const env = await openLines(URL);
        const identities = TestBed.inject(MemberIdentities);
        identities.record(
            [ANA_ID, LUIS_ID].map((userId, index) => ({
                userId,
                name: "Luis",
                email: `luis${String(index)}@example.com`,
            })),
            identities.session(),
        );
        await settle(env.fixture);
        const options = [...env.el.querySelectorAll<HTMLOptionElement>("#share-person option")];
        const labels = options.map((o) => o.textContent.trim());
        expect(labels).toEqual(expect.arrayContaining(["Luis (luis0@example.com)", "Luis (luis1@example.com)"]));
    });

    it("la persona añade counterpartyId y sus opciones traen los nombres", async () => {
        const env = await openLines(URL);
        const select = [...env.el.querySelectorAll("zx-my-share-lines select")].at(-1) as HTMLSelectElement;
        const options = [...select.options].map((o) => o.textContent.trim());
        expect(options[0]).toBe("Todas");
        expect(options).toEqual(expect.arrayContaining(["Luis", "Ana"]));
        choose(env, "Persona", LUIS_ID);
        await settle(env.fixture);
        expect(env.router.url).toBe(`${URL}?persona=${LUIS_ID}`);
        expect(pending(env)[0].params).toEqual({ page: "1", limit: "20", counterpartyId: LUIS_ID });
    });

    it("los tres filtros se combinan", async () => {
        const env = await openLines(`${URL}?origen=EXPENSE&direccion=i_owe&persona=${ANA_ID}`);
        expect(env.router.url).toBe(`${URL}?origen=EXPENSE&direccion=i_owe&persona=${ANA_ID}`);
        const [request] = env.seen.detail ?? [];
        expect(params(request)).toEqual({
            page: "1",
            limit: "20",
            origin: "EXPENSE",
            direction: "i_owe",
            counterpartyId: ANA_ID,
        });
    });

    it("los valores inválidos de la URL se normalizan y no viajan al servidor", async () => {
        const env = await openLines(`${URL}?origen=OTRO&direccion=x&persona=no-uuid&pagina=-3`);
        const [request] = env.seen.detail ?? [];
        expect(params(request)).toEqual({ page: "1", limit: "20" });
        expect([...env.el.querySelectorAll("button")].some((b) => text(b) === "Limpiar filtros")).toBe(false);
    });

    it("con filtros y resultados no hay botón fijo «Limpiar filtros»: el mockup solo trae los tres selectores", async () => {
        const env = await openLines(`${URL}?origen=PAYMENT`);
        expect([...env.el.querySelectorAll("button")].some((b) => text(b) === "Limpiar filtros")).toBe(false);
        expect(env.el.querySelectorAll("zx-my-share-lines select")).toHaveLength(3);
        expect((query(env.el, "#share-origin") as HTMLSelectElement).value).toBe("PAYMENT");
    });

    it("los filtros calcan el mockup: etiqueta sobre selector, dirección y persona lado a lado en móvil", async () => {
        const env = await openLines(URL);
        const group = query(env.el, "[role='group'][aria-label='Filtros del detalle']");
        expect(group.classList.contains("md:grid-cols-3")).toBe(true);
        expect(query(group, "label[for='share-origin']").textContent.trim()).toBe("Origen");
        expect(
            query(group, "#share-direction")
                .closest("zx-select-shell")
                ?.parentElement?.parentElement?.classList.contains("grid-cols-2"),
        ).toBe(true);
        expect(query(group, "#share-person").classList.contains("min-h-11")).toBe(true);
    });

    it("el filtro de persona conserva a quien viene en la URL aunque no esté en el resumen", async () => {
        const env = await openLines(`${URL}?persona=${REA}`);
        const select = query(env.el, "#share-person") as HTMLSelectElement;
        expect(select.value).toBe(REA);
        expect([...select.options].map((o) => o.textContent.trim())).toContain("Rea");
    });
});

describe("Mi parte: estados del detalle (R7, R5)", () => {
    it("esqueleto con aria-busy mientras llega la página", async () => {
        const env = await openLines(URL, { detail: "hold" });
        const section = query(env.el, "zx-my-share-lines section");
        expect(section.getAttribute("aria-busy")).toBe("true");
        expect(section.querySelector("zx-balances-skeleton")).not.toBeNull();
    });

    it("vacío sin filtros", async () => {
        const env = await openLines(URL, detail([]));
        const lines = query(env.el, "zx-my-share-lines");
        expect(text(lines)).toContain("Todavía no hay movimientos en tu parte");
        expect(text(lines)).not.toContain("Limpiar filtros");
    });

    it("vacío con filtros ofrece «Limpiar filtros»", async () => {
        const env = await openLines(`${URL}?origen=LOAN`, detail([]));
        const lines = query(env.el, "zx-my-share-lines");
        expect(text(lines)).toContain("Ningún movimiento coincide con estos filtros");
        const clear = [...lines.querySelectorAll("zx-empty-state button")].find((b) => text(b) === "Limpiar filtros");
        expect(clear).toBeDefined();
        (clear as HTMLElement).click();
        await settle(env.fixture);
        expect(env.router.url).toBe(URL);
    });

    it("el error muestra «Reintentar» que repite solo el detalle", async () => {
        const env = await openLines(URL, { detail: { fail: 500 } });
        const lines = query(env.el, "zx-my-share-lines");
        expect(lines.querySelector("zx-error-state")).not.toBeNull();
        [...lines.querySelectorAll("button")].find((b) => text(b) === "Reintentar")?.click();
        await settle(env.fixture);
        expect(env.http.match(() => true).map((r) => r.request.url.split("?")[0])).toEqual([URLS.detail]);
    });

    it("sin paginación con una sola página y con paginación si hay más", async () => {
        const one = await openLines(URL, detail());
        expect(one.el.querySelector("zx-movements-pager")).toBeNull();
        resetBody();
        const many = await openLines(URL, detail(marianaLines(), { total: 45, totalPages: 3 }));
        expect(text(query(many.el, "[data-testid='detail-pager']"))).toContain("Página 1 de 3");
    });

    it("el botón «Siguiente» va a la página 2 en la URL y en la consulta y devuelve el foco al encabezado", async () => {
        const env = await openLines(URL, detail(marianaLines(), { total: 45, totalPages: 3 }));
        query(env.el, "[data-testid='pager-next']").click();
        await settle(env.fixture);
        expect(env.router.url).toBe(`${URL}?pagina=2`);
        const [after] = pending(env);
        expect(after.params["page"]).toBe("2");
        after.request.flush(linePage(marianaLines(), { page: 2, total: 45, totalPages: 3 }));
        await settle(env.fixture);
        expect(document.activeElement?.id).toBe("detail-heading");
    });

    it("una página mayor que el total se corrige a la última y vuelve a pedir", async () => {
        const env = await openLines(`${URL}?pagina=5`, detail([], { page: 5, total: 25, totalPages: 2 }));
        expect(env.router.url).toBe(`${URL}?pagina=2`);
        expect(pending(env)[0].params["page"]).toBe("2");
    });

    it("una respuesta tardía de una consulta anterior se descarta", async () => {
        const env = await openLines(URL, { detail: "hold" });
        const [first] = pending(env);
        choose(env, "Origen", "EXPENSE");
        await settle(env.fixture);
        const [second] = pending(env);
        second.request.flush(linePage([line({ description: "Nueva" })]));
        await settle(env.fixture);
        first.request.flush(linePage([line({ description: "Vieja" })]));
        await settle(env.fixture);
        expect(rowsOf(env).map((row) => text(query(row, "[data-testid='line-description']")))).toEqual(["Nueva"]);
    });

    it("«Actualizar» en la vista personal vuelve a pedir el detalle con los mismos filtros", async () => {
        const env = await openLines(`${URL}?origen=PAYMENT`);
        [...env.el.querySelectorAll("button")].find((b) => text(b) === "Actualizar")?.click();
        await settle(env.fixture);
        const [request] = pending(env);
        expect(request.params).toEqual({ page: "1", limit: "20", origin: "PAYMENT" });
        await answer(env);
    });

    it("«Actualizar» conserva las líneas anteriores, sin esqueleto, hasta que llega la página nueva", async () => {
        const env = await openLines(URL);
        [...env.el.querySelectorAll("button")].find((b) => text(b) === "Actualizar")?.click();
        await settle(env.fixture);
        expect(rowsOf(env)).toHaveLength(2);
        expect(env.el.querySelector("zx-my-share-lines zx-balances-skeleton")).toBeNull();
        const [request] = pending(env);
        request.request.flush(linePage([line({ description: "Nueva" })]));
        await settle(env.fixture);
        expect(rowsOf(env).map((row) => text(query(row, "[data-testid='line-description']")))).toEqual(["Nueva"]);
    });
});

describe("Mi parte: línea de deuda del hogar", () => {
    const DEBT_REF = "44444444-4444-4444-8444-444444444401";

    it("una línea household_debt enlaza a /deudas/{refId} y el gasto sigue enlazando a /gastos-grupo", async () => {
        const env = await openLines(
            URL,
            detail([
                line({ type: "household_debt", origin: "HOUSEHOLD_DEBT", refId: DEBT_REF, description: "Reparación" }),
                line(),
            ]),
        );
        const [debt, expense] = rowsOf(env);
        const link = query(debt, "a[data-testid='debt-line-link']");
        expect(link.getAttribute("href")).toBe(`/deudas/${DEBT_REF}`);
        expect(expense.querySelector("a")?.getAttribute("href")).toBe(`/gastos-grupo/${RENT_EXPENSE_ID}`);
    });
});

describe("Mi parte: línea de préstamo", () => {
    const LOAN_REF = "55555555-5555-4555-8555-555555555501";

    it("una línea loan enlaza a /prestamos/{refId} y loan_payment no enlaza", async () => {
        const env = await openLines(
            URL,
            detail([
                line({ type: "loan", origin: "LOAN", refId: LOAN_REF, description: "Seguro" }),
                line({ type: "loan_payment", origin: "LOAN", refId: LOAN_REF, description: "Abono" }),
            ]),
        );
        const [loan, payment] = rowsOf(env);
        expect(query(loan, "a[data-testid='loan-line-link']").getAttribute("href")).toBe(`/prestamos/${LOAN_REF}`);
        expect(payment.querySelector("a")).toBeNull();
    });
});
