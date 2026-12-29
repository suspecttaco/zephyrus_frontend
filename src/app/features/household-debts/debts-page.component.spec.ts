import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { HeaderContext } from "@app/shared";
import { ANA_ID, group, GROUP_ID, LUIS_ID, OTHER_GROUP_ID, REA_ID } from "@app/core/groups/group-fixtures";
import {
    debtIn,
    debtPage,
    debtId,
    emptySummary,
    MARIANA_ID,
    oneOfEachDebt,
    summary,
    withCollected,
} from "@app/core/household-debts/household-debts-fixtures";
import { query } from "@app/testing/dom";
import {
    answer,
    buttons,
    failure,
    flushGroups,
    FOUR,
    GROUPS_URL,
    links,
    listTable,
    openList,
    params,
    pick,
    resetBody,
    setup,
    settle,
    text,
    type Env,
    type Replies,
} from "./debts-testing";

afterEach(resetBody);

const ids = { ana: ANA_ID, luis: LUIS_ID, mariana: MARIANA_ID, rea: REA_ID };
const names = { ana: "Ana Gómez", luis: "Luis", mariana: "Mariana", rea: "Rea" };

function as(who: keyof typeof ids) {
    return { me: ids[who], name: names[who] };
}

const refresh = (env: Pick<Env, "el">) => query(env.el, "[data-testid='refresh']");
const rows = (env: Pick<Env, "el">) => [...env.el.querySelectorAll<HTMLElement>("[data-testid='debt-link']")];
const chip = (env: Pick<Env, "el">, name: string) =>
    pick([...env.el.querySelectorAll<HTMLElement>("zx-debts-filters button")], (node) => text(node) === name);
const personRows = (env: Pick<Env, "el">) => [...env.el.querySelectorAll<HTMLElement>("[data-testid='person-row']")];
const summarySection = (env: Pick<Env, "el">) => query(env.el, "section[aria-label='Resumen']");
const listSection = (env: Pick<Env, "el">) => query(env.el, "section[aria-label='Lista de deudas']");
const plain = (element: Element) => element.textContent.replace(/\s+/g, " ").trim();

async function reload(env: Env, replies: Replies = {}) {
    await settle(env.fixture);
    return answer(env, listTable(), replies);
}

describe("marco y estados (R2)", () => {
    it("pinta la apertura calcada: kicker, título, ayuda y los tres botones del mockup", async () => {
        const env = await openList();
        expect(text(query(env.el, "[data-testid='debts-kicker']"))).toBe("Hogar · Familia Gómez");
        expect(text(query(env.el, "h1"))).toBe("Deudas del hogar");
        expect(text(query(env.el, "[data-testid='help']"))).toBe(
            "Seguimiento de deudas activas, cobros parciales, disputas y resolución.",
        );
        expect(text(refresh(env))).toBe("Actualizar");
        const register = pick(links(env), (a) => text(a) === "Registrar deuda");
        expect(register.getAttribute("href")).toBe("/deudas(modal:deuda-hogar/nueva)");
        expect(register.querySelector(".material-symbols-outlined")?.textContent).toBe("add");
        const loans = query(env.el, "[data-testid='loans-link']");
        expect(text(loans)).toBe("Préstamos");
        expect(loans.getAttribute("href")).toBe("/prestamos");
        expect(loans.querySelector(".material-symbols-outlined")?.textContent).toBe("trending_up");
        const opening = query(env.el, "[data-testid='debts-opening']");
        expect(opening.className).toContain("rounded-lg");
        expect(opening.className).toContain("sm:p-gutter-xl");
        expect(env.el.querySelectorAll("h1")).toHaveLength(1);
        expect(env.el.querySelectorAll("section h2").length).toBeGreaterThanOrEqual(2);
    });

    it("«Volver al grupo» sube al panel del hogar activo y la cabecera móvil lleva «Volver a hogar»", async () => {
        const env = await openList();
        await vi.waitFor(() => {
            expect(query(env.el, "[data-testid='back-to-group']").getAttribute("href")).toBe(`/grupo/${GROUP_ID}`);
        });
        expect(text(query(env.el, "[data-testid='back-to-group']"))).toBe("Volver al grupo");
        expect(TestBed.inject(HeaderContext).value()).toEqual({
            title: "Deudas del hogar",
            backLabel: "Volver a hogar",
            backLink: `/grupo/${GROUP_ID}`,
        });
    });

    it("cada bloque muestra su esqueleto con aria-busy mientras carga", async () => {
        const env = await setup();
        await flushGroups(env);
        expect(summarySection(env).getAttribute("aria-busy")).toBe("true");
        expect(listSection(env).getAttribute("aria-busy")).toBe("true");
        expect(env.el.querySelectorAll("zx-debts-skeleton").length).toBeGreaterThanOrEqual(2);
        await answer(env, listTable());
        expect(env.el.querySelector("[aria-busy='true']")).toBeNull();
    });

    it("mientras ActiveGroup carga muestra el esqueleto de la página y no los bloques", async () => {
        const env = await setup();
        expect(env.el.querySelector("zx-debts-skeleton")).not.toBeNull();
        expect(env.el.querySelector("zx-debts-summary")).toBeNull();
        expect(env.el.querySelector("[data-testid='refresh']")).toBeNull();
        env.http.match((r) => r.url === GROUPS_URL);
    });

    it("con error de ActiveGroup muestra el error y «Reintentar» llama a refresh", async () => {
        const env = await setup();
        TestBed.tick();
        const [first] = env.http.match((r) => r.url === GROUPS_URL);
        first.flush(failure(500).body, failure(500).init);
        await settle(env.fixture);
        expect(env.el.querySelector("zx-error-state")).not.toBeNull();
        const spy = vi.spyOn(TestBed.inject(ActiveGroup), "refresh");
        buttons(env)
            .find((b) => text(b) === "Reintentar")
            ?.click();
        expect(spy).toHaveBeenCalledOnce();
        env.http.match((r) => r.url === GROUPS_URL);
    });

    it("sin hogar muestra «Todavía no tienes un hogar» con el enlace a /grupo y no pide deudas", async () => {
        const env = await setup();
        await flushGroups(env, []);
        expect(env.el.textContent).toContain("Todavía no tienes un hogar");
        expect(
            links(env)
                .find((a) => text(a) === "Ir a Grupo familiar")
                ?.getAttribute("href"),
        ).toBe("/grupo");
        expect(env.http.match((r) => r.url.includes("/deudas-hogar"))).toHaveLength(0);
    });

    it.each([
        ["summary", "section[aria-label='Resumen']"],
        ["list", "section[aria-label='Lista de deudas']"],
    ])(
        "si %s falla con 500 solo ese bloque muestra el error y su «Reintentar» repite solo su consulta",
        async (key, selector) => {
            const env = await openList({}, { [key]: { fail: 500 } });
            const block = query(env.el, selector);
            expect(block.querySelector("zx-error-state")).not.toBeNull();
            const other = key === "summary" ? listSection(env) : summarySection(env);
            expect(other.querySelector("zx-error-state")).toBeNull();
            [...block.querySelectorAll("button")].find((b) => text(b) === "Reintentar")?.click();
            await settle(env.fixture);
            const seen = await answer(env, listTable());
            expect(
                Object.entries(seen)
                    .filter(([, requests]) => requests.length > 0)
                    .map(([name]) => name),
            ).toEqual([key]);
            expect(query(env.el, selector).querySelector("zx-error-state")).toBeNull();
        },
    );

    it("«Actualizar» pide una vez cada bloque y no oculta lo que ya se ve; un segundo clic no duplica", async () => {
        const env = await openList();
        refresh(env).click();
        refresh(env).click();
        await settle(env.fixture);
        expect(rows(env)).toHaveLength(4);
        expect(env.el.querySelector("zx-debts-skeleton")).toBeNull();
        expect(refresh(env).getAttribute("aria-busy")).toBe("true");
        const seen = await answer(env, listTable());
        expect(seen["summary"]).toHaveLength(1);
        expect(seen["list"]).toHaveLength(1);
        expect(refresh(env).getAttribute("aria-busy")).toBeNull();
    });

    it("abrir dos veces la pantalla pide dos veces cada bloque", async () => {
        const env = await openList();
        await env.harness.navigateByUrl("/grupo");
        await env.harness.navigateByUrl("/deudas");
        await settle(env.fixture);
        const seen = await answer(env, listTable());
        expect(seen["summary"]).toHaveLength(1);
        expect(seen["list"]).toHaveLength(1);
    });

    it("al cambiar de hogar pide con el otro grupo y no deja ver lo del anterior", async () => {
        const env = await setup();
        await flushGroups(env, [group(), group({ id: OTHER_GROUP_ID, name: "Vacaciones" })]);
        await answer(env, listTable());
        TestBed.inject(ActiveGroup).select(OTHER_GROUP_ID);
        TestBed.tick();
        await settle(env.fixture);
        expect(rows(env)).toHaveLength(0);
        expect(env.el.querySelector("zx-debts-skeleton")).not.toBeNull();
        const summaryRequest = env.http.expectOne((r) => r.url === "/api/v1/deudas-hogar/resumen");
        expect(summaryRequest.request.params.get("grupo")).toBe(OTHER_GROUP_ID);
        summaryRequest.flush(emptySummary());
        const list = env.http.expectOne((r) => r.url === "/api/v1/deudas-hogar");
        expect(list.request.params.get("grupo")).toBe(OTHER_GROUP_ID);
        expect(list.request.params.get("page")).toBe("1");
        list.flush(debtPage([]));
        env.http.match((r) => r.url.includes("/miembros"));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='debts-kicker']"))).toBe("Hogar · Vacaciones");
    });

    it("un 403 de la lista descarta el hogar y pasa a «sin hogar»", async () => {
        const env = await openList({}, { list: { fail: 403, code: "forbidden" } });
        expect(env.el.textContent).toContain("Todavía no tienes un hogar");
    });

    it("al cambiar de usuario el estado se reinicia antes de mostrar nada", async () => {
        const env = await openList();
        env.auth.user.set({ ...env.auth.user(), id: LUIS_ID, name: "Luis" });
        TestBed.tick();
        await settle(env.fixture);
        expect(rows(env)).toHaveLength(0);
        expect(env.el.querySelector("zx-debts-skeleton")).not.toBeNull();
        env.http.match(() => true);
    });

    it("la nota de solo lectura sale al lector del grupo y al global; la de participación solo a quien no administra", async () => {
        const reader = await openList(as("rea"));
        expect(text(query(reader.el, "[data-testid='read-only-note']"))).toBe(
            "Tu rol en este hogar es de solo lectura: puedes consultar, no registrar ni cambiar deudas.",
        );
        expect(reader.el.querySelector("a[data-testid='register-debt']")).toBeNull();
        resetBody();
        const global = await openList({ ...as("mariana"), role: "READER" });
        expect(global.el.querySelector("[data-testid='read-only-note']")).not.toBeNull();
        expect(global.el.querySelector("a[data-testid='register-debt']")).toBeNull();
        resetBody();
        const member = await openList(as("mariana"));
        expect(member.el.querySelector("[data-testid='read-only-note']")).toBeNull();
        expect(text(query(member.el, "[data-testid='participation-note']"))).toBe(
            "Aquí ves las deudas en las que participas: quien debe, quien cobra y quien administra el hogar.",
        );
        resetBody();
        const admin = await openList(as("ana"));
        expect(admin.el.querySelector("[data-testid='participation-note']")).toBeNull();
        expect(admin.el.querySelector("a[data-testid='register-debt']")).not.toBeNull();
    });
});

describe("resumen (R3)", () => {
    it("tres tarjetas con lo que entrega el servidor y las filas por persona sin netear", async () => {
        const env = await openList(as("mariana"));
        expect(text(query(env.el, "[data-testid='owed-amount']"))).toBe("$10.00");
        expect(text(query(env.el, "[data-testid='owed-count']"))).toBe("1 deuda abierta");
        expect(text(query(env.el, "[data-testid='owe-amount']"))).toBe("$55.00");
        expect(text(query(env.el, "[data-testid='owe-count']"))).toBe("3 deudas abiertas");
        expect(text(query(env.el, "[data-testid='disputed-amount']"))).toBe("$0.00");
        expect(env.el.textContent).toContain("Suma las dos direcciones");
        expect(env.el.textContent).not.toContain("Cobradas $");
        expect(text(query(summarySection(env), "[data-testid='card-owed'] span"))).toBe("Te deben");
        expect(query(env.el, "[data-testid='owed-amount']").className).toContain("text-success");
        expect(query(env.el, "[data-testid='owe-amount']").className).toContain("text-error");
        const byPerson = query(env.el, "section[aria-label='Por persona']");
        expect(text(query(byPerson, "h2"))).toBe("Por persona");
        const people = personRows(env);
        expect(people.map((row) => text(query(row, "[data-testid='person-name']")))).toEqual(["Ana", "Luis"]);
        expect(text(people[0])).toContain("Le debes $45.00");
        expect(people[0].querySelector("[data-testid='person-owes-you']")).toBeNull();
        expect(text(query(people[1], "[data-testid='person-owes-you']"))).toBe("Te debe $10.00");
        expect(text(query(people[1], "[data-testid='person-you-owe']"))).toBe("Le debes $10.00");
        expect(text(query(people[0], "[data-testid='person-you-owe-amount']"))).toBe("-$45.00");
        expect(text(query(people[1], "[data-testid='person-owes-you-amount']"))).toBe("+$10.00");
        expect(text(query(people[1], "[data-testid='person-you-owe-amount']"))).toBe("-$10.00");
        expect(query(people[1], "[data-testid='person-owes-you']").className).toContain("text-success");
        expect(query(people[1], "[data-testid='person-owes-you-amount']").className).toContain("text-success");
        expect(people.every((row) => row.querySelector("[data-testid='person-disputed']") === null)).toBe(true);
    });

    it("la insignia «En disputa» sale solo en la fila con disputa", async () => {
        const body = summary({
            disputedInCents: 2000,
            byPerson: [
                { userId: ANA_ID, owedToMeInCents: 0, iOweInCents: 2000, disputedInCents: 2000 },
                { userId: LUIS_ID, owedToMeInCents: 500, iOweInCents: 0, disputedInCents: 0 },
            ],
        });
        const env = await openList(as("mariana"), { summary: { body } });
        expect(text(query(env.el, "[data-testid='disputed-amount']"))).toBe("$20.00");
        const people = personRows(env);
        expect(text(query(people[0], "[data-testid='person-disputed']"))).toBe("En disputa $20.00");
        expect(people[1].querySelector("[data-testid='person-disputed']")).toBeNull();
    });

    it("todo en ceros muestra las tres tarjetas en cero, sin filas por persona, y mantiene la nota con el enlace a Balances", async () => {
        const env = await openList({}, { summary: { body: emptySummary() } });
        expect(text(query(env.el, "[data-testid='owed-amount']"))).toBe("$0.00");
        expect(text(query(env.el, "[data-testid='owed-count']"))).toBe("0 deudas abiertas");
        expect(text(query(env.el, "[data-testid='owe-count']"))).toBe("0 deudas abiertas");
        expect(personRows(env)).toHaveLength(0);
        const note = query(env.el, "[data-testid='summary-note']");
        expect(plain(note)).toContain(
            "El resumen cuenta tus deudas abiertas. Tus gastos compartidos y pagos entre personas están en Balances.",
        );
        expect(query(note, "a").getAttribute("href")).toBe("/balances");
    });

    it("un resumen fallido deja la lista intacta", async () => {
        const env = await openList({}, { summary: { fail: 500 } });
        expect(summarySection(env).querySelector("zx-error-state")).not.toBeNull();
        expect(rows(env)).toHaveLength(4);
    });

    it("sin nombres usa «Tú» para la sesión y «Miembro ·xxxx» con avatar neutro para los demás", async () => {
        const body = summary({
            byPerson: [
                { userId: ANA_ID, owedToMeInCents: 100, iOweInCents: 0, disputedInCents: 0 },
                { userId: LUIS_ID, owedToMeInCents: 100, iOweInCents: 0, disputedInCents: 0 },
            ],
        });
        const env = await openList({ ...as("ana"), names: false }, { summary: { body } });
        const people = personRows(env);
        expect(text(query(people[0], "[data-testid='person-name']"))).toBe("Tú");
        expect(text(query(people[1], "[data-testid='person-name']"))).toBe("Miembro ·c3d4");
        expect(plain(query(people[1], "zx-avatar"))).toBe("C3");
    });
});

describe("lista (R4)", () => {
    it("pide createdAt descendente, 20 por página, página 1 y ningún filtro", async () => {
        const env = await openList(as("mariana"));
        const [request] = env.seen["list"];
        expect(params(request)).toEqual({
            grupo: GROUP_ID,
            sortBy: "createdAt",
            order: "desc",
            limit: "20",
            page: "1",
        });
    });

    it("una fila por deuda con el par, el concepto, la insignia, el pendiente y enlace al detalle", async () => {
        const env = await openList(as("ana"));
        expect(rows(env)).toHaveLength(4);
        const [first] = rows(env);
        expect(text(query(first, "[data-testid='debt-pair']"))).toBe("Mariana → Tú");
        expect(text(query(first, "[data-testid='debt-concept']"))).toBe("Súper de la semana");
        expect(text(query(first, "zx-debt-status"))).toBe("Activa");
        expect(text(query(first, "[data-testid='debt-pending']"))).toBe("$40.00");
        expect(first.getAttribute("href")).toBe(`/deudas/${debtId("ACTIVE")}`);
        expect(query(first, "[data-testid='debt-pending']").className).toContain("text-success");
        expect(query(first, ".material-symbols-outlined").textContent).toBe("chevron_right");
        expect(first.className).toContain("rounded-md");
        expect(env.el.querySelectorAll("ul[aria-label='Deudas del hogar']")).toHaveLength(1);
    });

    it.each([
        ["ACTIVE", "Activa", "bg-primary-container"],
        ["DISPUTED", "En disputa", "bg-warning-container"],
        ["SETTLED", "Cobrada", "bg-success-container"],
        ["CANCELLED", "Anulada", "bg-surface-container"],
    ] as const)("la insignia de %s dice «%s», sin icono y con el tono %s", async (status, label, tone) => {
        const env = await openList({}, { list: { body: debtPage([debtIn(status)]) } });
        const badge = query(env.el, "zx-debt-status [data-testid='status-badge']");
        expect(text(badge)).toBe(label);
        expect(badge.querySelector(".material-symbols-outlined")).toBeNull();
        expect(badge.className).toContain(tone);
        expect(badge.className).toContain("text-label-sm");
    });

    it("la barra y «Cobrado … de …» solo con cobros; las fechas y el motivo según el estado", async () => {
        const partial = withCollected(debtIn("ACTIVE"), 1000);
        const data = [partial, debtIn("DISPUTED"), debtIn("SETTLED"), debtIn("CANCELLED"), debtIn("ACTIVE")];
        const env = await openList({}, { list: { body: debtPage(data) } });
        const items = rows(env);
        expect(text(query(items[0], "[data-testid='debt-progress']"))).toContain("Cobrado $10.00 de $40.00");
        expect(query(items[0], "[role='progressbar']").getAttribute("aria-valuenow")).toBe("25");
        expect(query(items[0], "[role='progressbar']").className).toContain("h-2");
        expect(text(query(items[0], "[data-testid='debt-date']"))).toBe("1 dic");
        expect(items[1].querySelector("[data-testid='debt-progress']")).toBeNull();
        expect(text(query(items[1], "[data-testid='debt-reason']"))).toBe("Motivo: Monto duplicado");
        expect(text(query(items[2], "[data-testid='debt-date']"))).toBe("Cobrada el 4 dic 2026");
        expect(text(query(items[3], "[data-testid='debt-date']"))).toBe("Anulada el 5 dic 2026");
        expect(text(query(items[4], "[data-testid='debt-date']"))).toBe("1 dic");
        expect(items[4].querySelector("[data-testid='debt-reason']")).toBeNull();
    });

    it("recorta el motivo largo", async () => {
        const long = "x".repeat(200);
        const disputed = debtIn("DISPUTED", {
            dispute: { reason: long, openedAt: "2026-12-03T18:00:00.000Z", resolution: "OPEN" },
        });
        const env = await openList({}, { list: { body: debtPage([disputed]) } });
        const reason = text(query(env.el, "[data-testid='debt-reason']"));
        expect(reason.length).toBeLessThan(100);
        expect(reason.endsWith("…")).toBe(true);
    });

    it.each([
        ["Activas", "activas", { estado: "ACTIVE" }],
        ["En disputa", "disputa", { estado: "DISPUTED" }],
        ["Cobradas", "cobradas", { estado: "SETTLED" }],
        ["Anuladas", "anuladas", { estado: "CANCELLED" }],
    ])("el chip «%s» pide %j y escribe estado=%s en la URL", async (label, slug, expected) => {
        const env = await openList(as("mariana"));
        chip(env, label).click();
        const seen = await reload(env);
        expect(env.router.url).toBe(`/deudas?estado=${slug}`);
        expect(params(seen["list"][0])).toMatchObject({ ...expected, page: "1" });
        expect(seen["list"][0].request.params.has("rol")).toBe(false);
        expect(chip(env, label).getAttribute("aria-pressed")).toBe("true");
    });

    it("«Todas» quita el estado y la participación pide el rol y reinicia la página", async () => {
        const env = await setup({ url: "/deudas?estado=activas&pagina=3" });
        await flushGroups(env);
        await answer(env, listTable(), { list: { body: debtPage(oneOfEachDebt(), { page: 3, totalPages: 3 }) } });
        chip(env, "Las que debo").click();
        let seen = await reload(env);
        expect(env.router.url).toBe("/deudas?estado=activas&participacion=debo");
        expect(params(seen["list"][0])).toMatchObject({ estado: "ACTIVE", rol: "deudor", page: "1" });
        chip(env, "Las que me deben").click();
        seen = await reload(env);
        expect(params(seen["list"][0])).toMatchObject({ rol: "acreedor" });
        chip(env, "Todas").click();
        seen = await reload(env);
        expect(env.router.url).toBe("/deudas?participacion=cobro");
        expect(seen["list"][0].request.params.has("estado")).toBe(false);
        const pressed = [...env.el.querySelectorAll("zx-debts-filters [role='group']")].map((group) =>
            [...group.querySelectorAll("button")].find((b) => b.getAttribute("aria-pressed") === "true"),
        );
        expect(pressed.map(text)).toEqual(["Todas", "Las que me deben"]);
    });

    it("los parámetros inválidos se normalizan a los valores por omisión", async () => {
        const env = await setup({ url: "/deudas?estado=raro&participacion=x&pagina=0" });
        await flushGroups(env);
        const seen = await answer(env, listTable());
        const request = params(seen["list"][0]);
        expect(request["page"]).toBe("1");
        expect("estado" in request).toBe(false);
        expect("rol" in request).toBe(false);
    });

    it("la paginación solo aparece con más de una página y una página fuera de rango se acota", async () => {
        const env = await openList({}, { list: { body: debtPage(oneOfEachDebt()) } });
        expect(env.el.querySelector("zx-movements-pager")).toBeNull();
        resetBody();
        const paged = await setup({ url: "/deudas?pagina=9" });
        await flushGroups(paged);
        await answer(paged, listTable(), { list: { body: debtPage([], { page: 9, totalPages: 2 }) } });
        await settle(paged.fixture);
        expect(paged.router.url).toBe("/deudas?pagina=2");
        await answer(paged, listTable(), { list: { body: debtPage(oneOfEachDebt(), { page: 2, totalPages: 2 }) } });
        expect(paged.el.querySelector("zx-movements-pager")).not.toBeNull();
    });

    it("vacío: «Todavía no hay deudas en este hogar» con «Registrar deuda» para quien puede", async () => {
        const env = await openList(as("ana"), { list: { body: debtPage([]) } });
        expect(listSection(env).textContent).toContain("Todavía no hay deudas en este hogar");
        expect(
            [...listSection(env).querySelectorAll("a")]
                .find((a) => text(a) === "Registrar deuda")
                ?.getAttribute("href"),
        ).toBe("/deudas(modal:deuda-hogar/nueva)");
        resetBody();
        const reader = await openList(as("rea"), { list: { body: debtPage([]) } });
        expect(listSection(reader).textContent).toContain("Todavía no hay deudas en este hogar");
        expect([...listSection(reader).querySelectorAll("a")]).toHaveLength(0);
    });

    it("vacío con filtro: «Ninguna deuda coincide con estos filtros» y «Quitar filtros» los limpia", async () => {
        const env = await setup({ url: "/deudas?estado=anuladas&participacion=debo" });
        await flushGroups(env);
        await answer(env, listTable(), { list: { body: debtPage([]) } });
        expect(listSection(env).textContent).toContain("Ninguna deuda coincide con estos filtros");
        pick([...listSection(env).querySelectorAll("button")], (b) => text(b) === "Quitar filtros").click();
        const seen = await reload(env);
        expect(env.router.url).toBe("/deudas");
        expect(seen["list"][0].request.params.has("estado")).toBe(false);
    });

    it("error 500 con «Reintentar» repite solo la lista", async () => {
        const env = await openList({}, { list: { fail: 500 } });
        pick([...listSection(env).querySelectorAll("button")], (b) => text(b) === "Reintentar").click();
        await settle(env.fixture);
        const seen = await answer(env, listTable());
        expect(seen["list"]).toHaveLength(1);
        expect(seen["summary"]).toHaveLength(0);
        expect(rows(env)).toHaveLength(4);
    });

    it("las filas entran escalonadas con zx-item-in y --zx-index", async () => {
        const env = await openList();
        const items = [...env.el.querySelectorAll<HTMLElement>("section[aria-label='Lista de deudas'] li.zx-item-in")];
        expect(items.map((item) => item.style.getPropertyValue("--zx-index"))).toEqual(["0", "1", "2", "3"]);
    });
});

describe("privacidad y frescura (R10, R12)", () => {
    it("solo pide /deudas-hogar, miembros y grupos: ni cuentas, ni movimientos, ni tablero, ni sesión", async () => {
        const env = await openList(as("mariana"));
        const paths = env.urls.map((url) => new URL(url, "http://localhost").pathname);
        for (const forbidden of ["/cuentas", "/movimientos", "/tablero", "/auth/"]) {
            expect(paths.some((path) => path.includes(forbidden))).toBe(false);
        }
        expect(paths.every((path) => path.includes("/deudas-hogar") || path.includes("/grupohogares"))).toBe(true);
    });

    it("no guarda datos en localStorage", async () => {
        const spy = vi.spyOn(Storage.prototype, "setItem");
        await openList(as("mariana"));
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });

    it("«Actualizar» y las respuestas actualizan el importe con el destello de valor", async () => {
        const env = await openList(as("mariana"));
        refresh(env).click();
        await settle(env.fixture);
        await answer(env, listTable(), { summary: { body: summary({ iOweInCents: 6000 }) } });
        expect(text(query(env.el, "[data-testid='owe-amount']"))).toBe("$60.00");
        expect(query(env.el, "[data-testid='owe-amount']").classList.contains("zx-value-flash")).toBe(true);
    });
});

describe("enlace desde el tablero: ?hogar= (R13)", () => {
    const other = () => group({ id: OTHER_GROUP_ID, name: "Vacaciones" });
    const OTHER_TABLE = () => ({
        summary: { url: "/api/v1/deudas-hogar/resumen", fallback: emptySummary() },
        list: { url: "/api/v1/deudas-hogar", fallback: debtPage([]) },
        members: { url: `${GROUPS_URL}/${OTHER_GROUP_ID}/miembros`, fallback: { data: FOUR } },
    });

    it("un hogar conocido se selecciona, se quita de la URL y se piden las deudas de ese hogar", async () => {
        const env = await setup({ url: `/deudas?hogar=${OTHER_GROUP_ID}` });
        await flushGroups(env, [group(), other()]);
        await settle(env.fixture);
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(OTHER_GROUP_ID);
        expect(env.router.url).toBe("/deudas");
        const seen = await answer(env, OTHER_TABLE());
        expect(seen["list"].map((r) => r.request.params.get("grupo"))).toEqual([OTHER_GROUP_ID]);
        expect(seen["summary"].map((r) => r.request.params.get("grupo"))).toEqual([OTHER_GROUP_ID]);
        expect(text(query(env.el, "[data-testid='debts-kicker']"))).toBe("Hogar · Vacaciones");
    });

    it("un hogar desconocido se ignora y también se quita de la URL", async () => {
        const env = await setup({ url: "/deudas?hogar=eeeeeeee-eeee-4eee-8eee-eeeeeeee0000" });
        await flushGroups(env, [group(), other()]);
        await settle(env.fixture);
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(GROUP_ID);
        expect(env.router.url).toBe("/deudas");
        const seen = await answer(env, listTable());
        expect(seen["list"].map((r) => r.request.params.get("grupo"))).toEqual([GROUP_ID]);
    });

    it("un valor que no es UUID se ignora", async () => {
        const env = await setup({ url: "/deudas?hogar=abc" });
        await flushGroups(env, [group(), other()]);
        await settle(env.fixture);
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(GROUP_ID);
        expect(env.router.url).toBe("/deudas");
        env.http.match(() => true);
    });

    it("mientras ActiveGroup carga espera: no selecciona ni pide deudas", async () => {
        const env = await setup({ url: `/deudas?hogar=${OTHER_GROUP_ID}` });
        TestBed.tick();
        await settle(env.fixture);
        expect(env.router.url).toBe(`/deudas?hogar=${OTHER_GROUP_ID}`);
        expect(env.http.match((r) => r.url.includes("/deudas-hogar"))).toHaveLength(0);
        env.http.match(() => true);
    });
});

describe("filas: vencimiento (F68 R19)", () => {
    it("abiertas con fecha la muestran y marcan las vencidas; las cerradas no", async () => {
        const env = await openList(
            {},
            {
                list: {
                    body: debtPage([
                        debtIn("ACTIVE", { dueDate: "2026-12-20" }),
                        debtIn("DISPUTED", { dueDate: "2026-12-01" }),
                        debtIn("SETTLED", { dueDate: "2026-12-01" }),
                        debtIn("CANCELLED"),
                    ]),
                },
            },
        );
        const rows = [...env.el.querySelectorAll("[data-testid='debt-link']")].map((row) => ({
            line: text(row.querySelector("[data-testid='due-date']")),
            badge: row.querySelector("[data-testid='overdue-badge']") !== null,
        }));
        expect(rows).toEqual([
            { line: "Vence el 20 dic 2026", badge: false },
            { line: "Venció el 1 dic 2026", badge: true },
            { line: "", badge: false },
            { line: "", badge: false },
        ]);
    });
});
