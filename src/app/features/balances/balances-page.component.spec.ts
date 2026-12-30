import { TestBed } from "@angular/core/testing";
import {
    ALIMENTOS_CATEGORY_ID,
    emptySummary,
    MARIANA_ID,
    netRows,
    planPayments,
    summaryFor,
    triangleDirect,
    triangleNets,
    trianglePlan,
} from "@app/core/balances/balances-fixtures";
import { ActiveGroup, MemberIdentities } from "@app/core/groups";
import { ANA_ID, group, LUIS_ID, OTHER_GROUP_ID, trio, learnNames } from "@app/core/groups/group-fixtures";
import { query } from "@app/testing/dom";
import { answer, buttons, open, resetBody, settle, text, URLS, type Env } from "./balances-testing";

afterEach(() => {
    vi.restoreAllMocks();
    resetBody();
});

const cards = (env: Env) => [...env.el.querySelectorAll("zx-member-balance-card")];
const planRowsOf = (env: Env) => [...env.el.querySelectorAll("zx-payment-plan li")];
const block = (env: Env, id: string): HTMLElement => {
    const section = query(env.el, `#${id}`).closest<HTMLElement>("section, aside");
    if (section === null) {
        throw new Error(`Sin bloque ${id}`);
    }
    return section;
};
const retryIn = (root: Element) => [...root.querySelectorAll("button")].find((b) => text(b) === "Reintentar");

describe("balance neto por miembro (R3)", () => {
    it("pinta una tarjeta por renglón en el orden del servidor con signo, insignia y «Pagó»", async () => {
        const env = await open();
        const rows = cards(env).map(text);
        expect(rows).toHaveLength(4);
        expect(rows[0]).toContain("Ana Gómez (tú)");
        expect(rows[0]).toContain("Pagó $120.00");
        expect(rows[0]).toContain("A favor");
        expect(rows[0]).toContain("+$80.00");
        expect(rows[1]).toContain("Rea");
        expect(rows[1]).toContain("Pagó $0.00");
        expect(rows[1]).toContain("Al corriente");
        expect(rows[1]).toContain("$0.00");
        expect(rows[2]).toContain("Luis");
        expect(rows[2]).toContain("Pagó $30.00");
        expect(rows[2]).toContain("Debe");
        expect(rows[2]).toContain("-$25.00");
        expect(rows[3]).toContain("Mariana");
        expect(rows[3]).toContain("Pagó $0.00");
        expect(rows[3]).toContain("-$55.00");
    });

    it("«(tú)» y avatar primario solo en la persona de la sesión, con iniciales del nombre", async () => {
        const env = await open();
        expect(env.el.textContent.match(/\(tú\)/g)).toHaveLength(1);
        const avatars = cards(env).map((card) => query(card, "zx-avatar").className);
        expect(avatars[0]).toContain("bg-primary");
        expect(avatars[1]).toContain("bg-surface-container");
        expect(query(cards(env)[0], "zx-avatar").textContent.trim()).toBe("AG");
        expect(query(cards(env)[1], "zx-avatar").textContent.trim()).toBe("R");
    });

    it("la tarjeta calca el mockup: avatar de 40 px, nombre con quiebre de palabras y monto en una línea", async () => {
        const env = await open();
        const card = cards(env)[0];
        expect(card.classList.contains("rounded-lg")).toBe(true);
        expect(query(card, "zx-avatar").className).toContain("w-10");
        expect(query(card, "[data-testid='member-name']").classList.contains("[overflow-wrap:anywhere]")).toBe(true);
        expect(query(card, "[data-testid='net-amount']").classList.contains("whitespace-nowrap")).toBe(true);
        expect(query(env.el, "#net-heading ~ ul").classList.contains("md:grid-cols-2")).toBe(true);
    });

    it("usa el nombre recordado de un miembro con avatar de iniciales", async () => {
        const env = await open({}, { nets: "hold" });
        learnNames(TestBed.inject(MemberIdentities), { [LUIS_ID]: "Luis Pérez" });
        await answer(env);
        const luis = cards(env).find((card) => text(card).includes("Luis Pérez"));
        expect(luis).toBeDefined();
        expect(query(luis ?? env.el, "zx-avatar").textContent.trim()).toBe("LP");
    });

    it("el signo y la insignia son texto, no solo color", async () => {
        const env = await open();
        const luis = cards(env)[2];
        expect(text(query(luis, "zx-badge"))).toBe("Debe");
        expect(query(luis, "[data-testid='net-amount']").textContent.trim()).toBe("-$25.00");
    });

    it("la línea de control confirma que la suma es $0.00", async () => {
        const env = await open();
        expect(text(query(env.el, "[data-testid='sum-line']"))).toBe("La suma de los saldos es $0.00");
    });

    it("si la suma no fuera cero omite la línea y lo anota en consola de desarrollo", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const env = await open({}, { nets: { body: { data: [{ userId: ANA_ID, netInCents: 100 }] } } });
        expect(env.el.querySelector("[data-testid='sum-line']")).toBeNull();
        expect(warn).toHaveBeenCalled();
    });

    it("sin el resumen omite la línea «Pagó» y conserva todo lo demás", async () => {
        const env = await open({}, { summary: { fail: 500 } });
        expect(cards(env)).toHaveLength(4);
        expect(env.el.querySelector("[data-testid='paid-line']")).toBeNull();
        expect(text(cards(env)[0])).toContain("+$80.00");
    });

    it("quien ya no es miembro lleva la nota «Ya no es miembro»", async () => {
        const stranger = "99999999-9999-4999-8999-999999999999";
        const env = await open(
            {},
            {
                nets: {
                    body: {
                        data: [
                            { userId: ANA_ID, netInCents: 100 },
                            { userId: stranger, netInCents: -100 },
                        ],
                    },
                },
            },
        );
        const notes = [...env.el.querySelectorAll("[data-testid='former-note']")];
        expect(notes.map(text)).toEqual(["Ya no es miembro"]);
        expect(text(cards(env)[1])).toContain("Miembro ·9999");
    });

    it("sin la lista de miembros no marca a nadie como exmiembro", async () => {
        const stranger = "99999999-9999-4999-8999-999999999999";
        const env = await open(
            {},
            {
                members: { fail: 500 },
                nets: { body: { data: [{ userId: stranger, netInCents: 0 }] } },
            },
        );
        expect(env.el.querySelector("[data-testid='former-note']")).toBeNull();
    });

    it("la tarjeta de un exmiembro se queda en la lista aunque los miembros sean otros", async () => {
        const env = await open({}, { members: { body: { data: trio() } } });
        const notes = [...env.el.querySelectorAll("[data-testid='former-note']")];
        expect(notes).toHaveLength(1);
        expect(text(notes[0].closest("zx-member-balance-card"))).toContain("Miembro ·7a8b");
    });

    it("sin saldos muestra el estado vacío del bloque", async () => {
        const env = await open({}, { nets: { body: { data: [] } } });
        expect(text(block(env, "net-heading"))).toContain("Todavía no hay saldos en este hogar");
    });

    it("las tarjetas entran escalonadas con su índice", async () => {
        const env = await open();
        const items = [...env.el.querySelectorAll("#net-heading ~ ul > li")];
        expect(items.map((li) => li.classList.contains("zx-item-in"))).toEqual([true, true, true, true]);
        expect(items.map((li) => (li as HTMLElement).style.getPropertyValue("--zx-index"))).toEqual([
            "0",
            "1",
            "2",
            "3",
        ]);
    });

    it("al actualizar un neto que cambió resalta el importe", async () => {
        const env = await open();
        const amount = () => query(cards(env)[0], "[data-testid='net-amount']");
        expect(amount().classList.contains("zx-value-flash")).toBe(false);
        buttons(env)
            .find((b) => text(b) === "Actualizar")
            ?.click();
        await settle(env.fixture);
        const changed = netRows().map((row) => (row.userId === ANA_ID ? { ...row, netInCents: 9000 } : row));
        await answer(env, { nets: { body: { data: changed } } });
        expect(text(amount())).toBe("+$90.00");
        expect(amount().classList.contains("zx-value-flash")).toBe(true);
    });
});

describe("plan mínimo de pagos (R4)", () => {
    it("al actualizar las marcas se conservan hasta que llega «balance» y no queda esqueleto", async () => {
        const env = await open();
        const marks = () => [...env.el.querySelectorAll("[data-testid='plan-mark']")].map(text);
        const before = marks();
        expect(before.length).toBeGreaterThan(0);
        buttons(env)
            .find((b) => text(b) === "Actualizar")
            ?.click();
        await settle(env.fixture);
        await answer(env, { direct: "hold" });
        expect(marks()).toEqual(before);
        expect(env.el.querySelector("zx-payment-plan zx-balances-skeleton")).toBeNull();
    });

    it("pinta el sondeo con titular, filas del servidor, marcas y la nota fija", async () => {
        const env = await open();
        expect(text(query(env.el, "[data-testid='plan-headline']"))).toBe("2 transferencias saldan el grupo");
        const rows = planRowsOf(env).map(text);
        expect(rows).toHaveLength(2);
        expect(rows[0]).toContain("Mariana → Tú");
        expect(rows[0]).toContain("$55.00");
        expect(rows[0]).toContain("Saldo directo parcial: $40.00");
        expect(rows[1]).toContain("Luis → Tú");
        expect(rows[1]).toContain("$25.00");
        expect(rows[1]).toContain("Se puede saldar directamente");
        expect(text(query(env.el, "[data-testid='plan-note']"))).toBe(
            "Es un plan sugerido para saldar con pocas transferencias. No crea liquidaciones ni mueve dinero.",
        );
    });

    it("la persona de la sesión aparece como «Tú» y las filas no se resaltan: el mockup no lo trae", async () => {
        const env = await open({}, {});
        const pairs = [...env.el.querySelectorAll("[data-testid='plan-pair']")].map(text);
        expect(pairs).toEqual(["Mariana → Tú", "Luis → Tú"]);
        expect(planRowsOf(env).some((li) => li.classList.contains("border-primary"))).toBe(false);
        expect(planRowsOf(env).every((li) => li.classList.contains("bg-surface-container-low"))).toBe(true);
    });

    it("«Tú» también como deudor", async () => {
        const env = await open(
            { me: LUIS_ID, name: "Luis Pérez" },
            { plan: { body: { data: [{ debtorId: LUIS_ID, creditorId: ANA_ID, amountInCents: 2500 }] } } },
        );
        expect(text(query(env.el, "[data-testid='plan-pair']"))).toBe("Tú → Ana");
        expect(text(query(env.el, "[data-testid='plan-headline']"))).toBe("1 transferencia salda el grupo");
    });

    it("el triángulo no tiene saldo directo entre la pareja del plan", async () => {
        const env = await open(
            {},
            {
                nets: { body: { data: triangleNets() } },
                plan: { body: { data: trianglePlan() } },
                direct: { body: { data: triangleDirect() } },
            },
        );
        expect(text(query(env.el, "[data-testid='plan-mark']"))).toBe("Sin saldo directo: se salda en pasos");
    });

    it("el plan vacío dice «Todos están al corriente» y no hay titular", async () => {
        const env = await open({}, { plan: { body: { data: [] } } });
        expect(text(query(env.el, "[data-testid='plan-empty']"))).toBe("Todos están al corriente");
        expect(env.el.querySelector("[data-testid='plan-headline']")).toBeNull();
        expect(env.el.querySelector("zx-payment-plan li")).toBeNull();
    });

    it("no ofrece botones de pago y su único enlace lleva a «Liquidaciones» debajo de la nota", async () => {
        const env = await open();
        const names = buttons(env)
            .filter((b) => b.getAttribute("role") !== "tab")
            .map(text);
        expect(names).toEqual(["Actualizar"]);
        expect(env.el.querySelector("zx-payment-plan button")).toBeNull();
        const links = [...env.el.querySelectorAll("zx-payment-plan a")];
        expect(links.map(text)).toEqual(["Saldar o ver liquidaciones"]);
        expect(links[0].getAttribute("href")).toBe("/liquidaciones");
        const note = query(env.el, "[data-testid='plan-note']");
        expect(note.compareDocumentPosition(links[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(env.el.textContent).not.toContain("Saldar ahora");
        expect(env.el.textContent).not.toContain("Notificar pago");
    });

    it("si «balance» falla muestra el plan sin marcas y el aviso", async () => {
        const env = await open({}, { direct: { fail: 500 } });
        expect(planRowsOf(env)).toHaveLength(2);
        expect(env.el.querySelector("[data-testid='plan-mark']")).toBeNull();
        expect(text(query(env.el, "zx-payment-plan zx-alert"))).toContain(
            "No se pudo comprobar qué pagos se pueden saldar directamente.",
        );
    });

    it("el monto del plan no se altera aunque haya saldo directo mayor", async () => {
        const env = await open(
            {},
            {
                direct: { body: { data: [{ debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 9999 }] } },
                plan: { body: { data: planPayments().slice(0, 1) } },
            },
        );
        expect(text(query(env.el, "[data-testid='plan-amount']"))).toBe("$55.00");
        expect(text(query(env.el, "[data-testid='plan-mark']"))).toBe("Se puede saldar directamente");
    });
});

describe("resumen del hogar (R2)", () => {
    it("muestra total, número de gastos, categoría, pagadores y pagos pendientes", async () => {
        const env = await open();
        expect(text(query(env.el, "[data-testid='summary-total']"))).toBe("$150.00");
        expect(text(query(env.el, "[data-testid='summary-count']"))).toBe("2 gastos");
        const categories = [...env.el.querySelectorAll("[data-testid='category-row']")].map(text);
        expect(categories).toHaveLength(1);
        expect(categories[0]).toContain("Alimentos");
        expect(categories[0]).toContain("$150.00");
        expect(categories[0]).toContain("100%");
        const payers = [...env.el.querySelectorAll("[data-testid='payer-row']")].map(text);
        expect(payers[0]).toContain("Tú");
        expect(payers[0]).toContain("$120.00");
        expect(payers[1]).toContain("Luis");
        expect(payers[1]).toContain("$30.00");
        expect(text(query(env.el, "[data-testid='summary-pending']"))).toBe("2 pagos pendientes por $40.00");
    });

    it("pide el resumen sin from ni to", async () => {
        const env = await open();
        const [request] = env.seen.summary ?? [];
        expect(request.request.params.keys()).toEqual([]);
    });

    it("la barra de progreso lleva el porcentaje y su nombre accesible", async () => {
        const env = await open();
        const bar = query(env.el, "[data-testid='category-row'] [role='progressbar']");
        expect(bar.getAttribute("aria-valuenow")).toBe("100");
        expect(bar.getAttribute("aria-label")).toBe("Alimentos: 100% del total");
    });

    it("sin pagos pendientes lo dice y un solo gasto va en singular", async () => {
        const summary = summaryFor({
            expenses: {
                count: 1,
                totalInCents: 3000,
                byCategory: [
                    { categoryId: ALIMENTOS_CATEGORY_ID, categoryName: "Alimentos", count: 1, totalInCents: 3000 },
                ],
                byPayer: [{ userId: LUIS_ID, count: 1, totalInCents: 3000 }],
            },
            settlements: { ...summaryFor().settlements, pendingCount: 0, pendingInCents: 0 },
        });
        const env = await open({}, { summary: { body: { data: summary } } });
        expect(text(query(env.el, "[data-testid='summary-count']"))).toBe("1 gasto");
        expect(text(query(env.el, "[data-testid='summary-pending']"))).toBe("Sin pagos pendientes");
    });

    it("1 pago pendiente va en singular", async () => {
        const base = summaryFor();
        const env = await open(
            {},
            {
                summary: {
                    body: {
                        data: { ...base, settlements: { ...base.settlements, pendingCount: 1, pendingInCents: 1000 } },
                    },
                },
            },
        );
        expect(text(query(env.el, "[data-testid='summary-pending']"))).toBe("1 pago pendiente por $10.00");
    });

    it.each(["Unknown", ""])(
        "un nombre de categoría %j es «Otra categoría» y el icono sale del id (F69 R19, R21)",
        async (categoryName) => {
            const base = summaryFor();
            const env = await open(
                {},
                {
                    summary: {
                        body: {
                            data: {
                                ...base,
                                expenses: {
                                    ...base.expenses,
                                    byCategory: [
                                        {
                                            categoryId: "d0000000-0000-4000-8000-000000000001",
                                            categoryName,
                                            count: 2,
                                            totalInCents: 15000,
                                        },
                                    ],
                                },
                            },
                        },
                    },
                },
            );
            const row = query(env.el, "[data-testid='category-row']");
            expect(text(row)).toContain("Otra categoría");
            expect(row.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("sell");
        },
    );

    it("usa el nombre que manda el servidor, con el icono de la predeterminada, sin pedir la lista (F69 R19)", async () => {
        const base = summaryFor();
        const env = await open(
            {},
            {
                summary: {
                    body: {
                        data: {
                            ...base,
                            expenses: {
                                ...base.expenses,
                                byCategory: [
                                    {
                                        categoryId: ALIMENTOS_CATEGORY_ID,
                                        categoryName: "Despensa",
                                        count: 2,
                                        totalInCents: 15000,
                                    },
                                ],
                            },
                        },
                    },
                },
            },
        );
        const row = query(env.el, "[data-testid='category-row']");
        expect(text(row)).toContain("Despensa");
        expect(row.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("shopping_bag");
        env.http.expectNone((r) => r.url.includes("categor"));
    });

    it("ordena categorías y pagadores por monto descendente y los porcentajes no suman 100 ni dan NaN", async () => {
        const [a, b, c] = ["01", "02", "03"].map((n) => `c0000000-0000-4000-8000-0000000000${n}`);
        const base = summaryFor();
        const env = await open(
            {},
            {
                summary: {
                    body: {
                        data: {
                            ...base,
                            expenses: {
                                count: 3,
                                totalInCents: 100,
                                byCategory: [
                                    { categoryId: a, categoryName: "Alimentos", count: 1, totalInCents: 33 },
                                    { categoryId: b, categoryName: "Renta", count: 1, totalInCents: 33 },
                                    { categoryId: c, categoryName: "Servicios", count: 1, totalInCents: 34 },
                                ],
                                byPayer: [
                                    { userId: LUIS_ID, count: 1, totalInCents: 10 },
                                    { userId: ANA_ID, count: 2, totalInCents: 90 },
                                ],
                            },
                        },
                    },
                },
            },
        );
        const rows = [...env.el.querySelectorAll("[data-testid='category-row']")].map(text);
        expect(rows[0]).toContain("Servicios");
        expect(rows[0]).toContain("34%");
        expect(rows[1]).toContain("33%");
        expect(rows[2]).toContain("33%");
        expect(env.el.textContent).not.toContain("NaN");
        const payers = [...env.el.querySelectorAll("[data-testid='payer-row']")].map(text);
        expect(payers[0]).toContain("Tú");
    });

    it("un hogar sin gastos muestra el estado vacío con el enlace a /gastos-grupo y sin «Agregar gasto»", async () => {
        const env = await open({}, { summary: { body: { data: emptySummary() } } });
        const summary = query(env.el, "zx-household-summary");
        expect(text(summary)).toContain("Aún no hay gastos en este hogar");
        expect(query(summary, "a").getAttribute("href")).toBe("/gastos-grupo");
        expect(text(summary)).not.toContain("Agregar gasto");
        expect(text(summary)).not.toContain("NaN");
    });

    it("con stale muestra el aviso discreto con aria de estado", async () => {
        const base = summaryFor();
        const env = await open(
            {},
            { summary: { body: { data: { ...base, consistency: { mode: "eventual", stale: true } } } } },
        );
        const alert = query(env.el, "zx-household-summary zx-alert");
        expect(text(alert)).toBe("El resumen puede tardar unos segundos en reflejar los últimos cambios.");
        expect(alert.getAttribute("role")).toBe("status");
    });

    it("sin stale no hay aviso", async () => {
        const env = await open();
        expect(env.el.querySelector("zx-household-summary zx-alert")).toBeNull();
    });
});

describe("estados por bloque (R5)", () => {
    it("mientras llegan los datos cada bloque muestra su esqueleto con aria-busy", async () => {
        const env = await open({}, { nets: "hold", plan: "hold", direct: "hold", summary: "hold" });
        for (const id of ["net-heading", "plan-heading", "summary-heading"]) {
            const section = block(env, id);
            expect(section.getAttribute("aria-busy")).toBe("true");
            expect(section.querySelector("zx-balances-skeleton")).not.toBeNull();
        }
    });

    it.each([
        ["nets", "net-heading", URLS.nets],
        ["plan", "plan-heading", URLS.plan],
        ["summary", "summary-heading", URLS.summary],
    ] as const)("si %s falla muestra su error y los otros bloques siguen", async (key, heading, url) => {
        const env = await open({}, { [key]: { fail: 500 } });
        const failed = block(env, heading);
        expect(failed.querySelector("zx-error-state")).not.toBeNull();
        const others = ["net-heading", "plan-heading", "summary-heading"].filter((id) => id !== heading);
        for (const id of others) {
            expect(block(env, id).querySelector("zx-error-state")).toBeNull();
        }
        retryIn(failed)?.click();
        await settle(env.fixture);
        const requested = env.http.match(() => true).map((r) => r.request.url);
        expect(requested).toEqual([url]);
    });

    it("«Reintentar» de un bloque lo repone al llegar la respuesta", async () => {
        const env = await open({}, { summary: { fail: 500 } });
        retryIn(block(env, "summary-heading"))?.click();
        await settle(env.fixture);
        await answer(env);
        expect(env.el.querySelector("zx-household-summary zx-error-state")).toBeNull();
        expect(text(query(env.el, "[data-testid='summary-total']"))).toBe("$150.00");
    });

    it("un 403 de balances descarta el hogar y pasa al siguiente", async () => {
        const env = await open(
            { groups: [group(), group({ id: OTHER_GROUP_ID, name: "Zona norte" })] },
            { nets: { fail: 403, code: "forbidden" } },
        );
        const active = TestBed.inject(ActiveGroup);
        expect(active.activeId()).toBe(OTHER_GROUP_ID);
        expect(active.groups()?.map((g) => g.id)).toEqual([OTHER_GROUP_ID]);
        const urls = env.http.match((r) => r.url.includes("/grupos/")).map((r) => r.request.url);
        expect(urls.some((u) => u.includes(OTHER_GROUP_ID))).toBe(true);
    });

    it("un 404 de balances también descarta el hogar", async () => {
        await open({}, { nets: { fail: 404, code: "not_found" } });
        expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
    });
});

describe("permisos y privacidad (R8)", () => {
    it.each([
        ["administrador del grupo", "MEMBER" as const, ANA_ID, trio()],
        ["miembro", "MEMBER" as const, LUIS_ID, trio()],
        ["lector del grupo", "MEMBER" as const, trio()[2].userId, trio()],
        ["lector global", "READER" as const, ANA_ID, trio()],
    ])("%s ve las mismas tarjetas y ninguna acción de escritura", async (_label, role, me, members) => {
        const env = await open({ role, me }, { members: { body: { data: members } } });
        expect(cards(env)).toHaveLength(4);
        expect(planRowsOf(env)).toHaveLength(2);
        expect(env.el.querySelector("a[href='/gastos-grupo/nuevo']")).toBeNull();
        const names = buttons(env)
            .filter((b) => b.getAttribute("role") !== "tab")
            .map(text);
        expect(names).toEqual(["Actualizar"]);
    });

    it("solo pide las seis vistas del hogar y los miembros: nada de cuentas, movimientos ni tablero", async () => {
        const env = await open();
        expect(() => {
            env.http.verify();
        }).not.toThrow();
        const urls = Object.values(env.seen)
            .flat()
            .map((r) => r.request.url);
        for (const url of urls) {
            expect(url).not.toMatch(/\/(cuentas|movimientos|tablero|auth)\b/);
        }
        expect(urls.every((url) => /\/(grupos|grupohogares)/.test(url))).toBe(true);
    });

    it("no guarda los datos en localStorage", async () => {
        const set = vi.spyOn(Storage.prototype, "setItem");
        await open();
        expect(set.mock.calls.filter(([key]) => !key.startsWith("zx.household."))).toEqual([]);
    });
});

describe("accesibilidad y diseño (R13)", () => {
    it("cada bloque tiene su h2 y la página un solo h1", async () => {
        const env = await open();
        expect(env.el.querySelectorAll("h1")).toHaveLength(1);
        const h2 = [...env.el.querySelectorAll("h2")].map(text);
        expect(h2).toEqual(
            expect.arrayContaining(["Balance neto por miembro", "Plan mínimo de pagos", "Resumen del hogar"]),
        );
    });

    it("las listas son listas semánticas", async () => {
        const env = await open();
        expect(env.el.querySelectorAll("ul[aria-label='Balance neto de cada miembro'] > li")).toHaveLength(4);
        expect(env.el.querySelectorAll("ul[aria-label='Pagos del plan mínimo'] > li")).toHaveLength(2);
    });

    it("los importes van en fuente mono", async () => {
        const env = await open();
        expect(query(env.el, "[data-testid='net-amount']").className).toContain("font-mono");
        expect(query(env.el, "[data-testid='plan-amount']").className).toContain("font-mono");
    });
});
