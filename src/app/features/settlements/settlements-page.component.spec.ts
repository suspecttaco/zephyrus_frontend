import { TestBed } from "@angular/core/testing";
import { MARIANA_ID, planPayments, triangleDirect, trianglePlan } from "@app/core/balances/balances-fixtures";
import { ActiveGroup, type Member } from "@app/core/groups";
import { ANA_ID, group, GROUP_ID, LUIS_ID, OTHER_GROUP_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { settlementPage } from "@app/core/settlements/settlements-fixtures";
import { HeaderContext } from "@app/shared";
import { query } from "@app/testing/dom";
import {
    answer,
    buttons,
    FOUR,
    failure,
    flushGroups,
    GROUPS_URL,
    links,
    listTable,
    openList,
    resetBody,
    setup,
    settle,
    text,
    type Env,
} from "./settlements-testing";

afterEach(resetBody);

const RASO: Member[] = FOUR.map((item) => (item.userId === ANA_ID ? { ...item, role: "MEMBER" } : item));

const ids = { ana: ANA_ID, luis: LUIS_ID, mariana: MARIANA_ID, rea: REA_ID };

function as(who: keyof typeof ids) {
    const names = { ana: "Ana Gómez", luis: "Luis", mariana: "Mariana", rea: "Rea" };
    return { me: ids[who], name: names[who] };
}

const pairRows = (env: Pick<Env, "el">) => [...env.el.querySelectorAll<HTMLElement>("[data-testid='pair-row']")];
const planRows = (env: Pick<Env, "el">) => [...env.el.querySelectorAll<HTMLElement>("[data-testid='plan-row']")];
const sentences = (env: Pick<Env, "el">) =>
    [...env.el.querySelectorAll("[data-testid='pair-sentence']")].map((node) => text(node));
const settleLinks = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("a[data-testid='pair-settle']")];
const planSettle = (env: Pick<Env, "el">) => [
    ...env.el.querySelectorAll<HTMLAnchorElement>("a[data-testid='plan-settle']"),
];
const refresh = (env: Pick<Env, "el">) => query(env.el, "[data-testid='refresh']");
const sectionOf = (env: Pick<Env, "el">, label: string) => query(env.el, `section[aria-label='${label}']`);

const PLAN = "Plan mínimo de pagos";
const LIST = "Liquidaciones";

describe("marco y estados (R2)", () => {
    it("pinta el título, la ayuda, el hogar activo y «Actualizar»", async () => {
        const env = await openList();
        expect(text(query(env.el, "h1"))).toBe("Saldos, plan mínimo y liquidaciones");
        expect(text(query(env.el, "[data-testid='help']"))).toBe(
            "Saldos por pares, transferencias sugeridas para liquidar todo y seguimiento en cinco estados.",
        );
        expect(text(query(env.el, "[data-testid='settlements-kicker']"))).toBe("Hogar · Familia Gómez");
        expect(text(refresh(env))).toBe("Actualizar");
        expect(env.el.querySelectorAll("h1")).toHaveLength(1);
        expect(env.el.querySelectorAll("section h2").length).toBeGreaterThanOrEqual(4);
    });

    it("calca la apertura: tarjeta p-md/p-xl, h1 solo para lectores en móvil y h2 visual solo en móvil", async () => {
        const env = await openList();
        const opening = query(env.el, "[data-testid='settlements-opening']");
        for (const name of [
            "rounded-lg",
            "border",
            "p-gutter-md",
            "md:p-gutter-xl",
            "md:flex-row",
            "md:justify-between",
        ]) {
            expect(opening.classList.contains(name)).toBe(true);
        }
        const h1 = query(opening, "h1");
        expect(h1.classList.contains("max-md:sr-only")).toBe(true);
        expect(h1.classList.contains("text-headline-lg")).toBe(true);
        const h2 = query(opening, "h2");
        expect(h2.classList.contains("md:hidden")).toBe(true);
        expect(h2.classList.contains("text-display-lg-mobile")).toBe(true);
        expect(text(h2)).toBe("Saldos, plan mínimo y liquidaciones");
        expect(refresh(env).classList.contains("max-md:hidden")).toBe(true);
    });

    it("las dos columnas son lg:grid-cols-2: saldos y plan a la izquierda, liquidaciones a la derecha", async () => {
        const env = await openList();
        const grid = query(env.el, ".lg\\:grid-cols-2");
        expect(grid.classList.contains("lg:grid-cols-2")).toBe(true);
        expect(query(env.el, "zx-pair-balances").nextElementSibling?.tagName).toBe("ZX-SETTLE-PLAN");
        expect(grid.lastElementChild?.tagName).toBe("ZX-SETTLEMENTS-LIST");
    });

    it("conecta la cabecera móvil: «Liquidaciones», «Volver a hogar» hacia el grupo activo y «Actualizar»", async () => {
        const env = await openList();
        const context = TestBed.inject(HeaderContext).value();
        expect(context?.title).toBe("Liquidaciones");
        expect(context?.backLabel).toBe("Volver a hogar");
        expect(context?.backLink).toBe(`/grupo/${GROUP_ID}`);
        expect(context?.action?.label).toBe("Actualizar");
        expect(context?.action?.run).toBeDefined();
        context?.action?.run?.();
        await settle(env.fixture);
        expect(refresh(env).getAttribute("aria-busy")).toBe("true");
        await answer(env, listTable());
    });

    it("«Volver al grupo» abre el panel del hogar activo y, sin hogar, la lista de grupos", async () => {
        const env = await openList();
        const link = query(env.el, "[data-testid='back-to-group']");
        expect(link.getAttribute("href")).toBe(`/grupo/${GROUP_ID}`);
        expect(text(link)).toBe("Volver al grupo");
        expect(link.parentElement?.classList.contains("max-md:hidden")).toBe(true);
        resetBody();
        const empty = await setup();
        await flushGroups(empty, []);
        expect(query(empty.el, "[data-testid='back-to-group']").getAttribute("href")).toBe("/grupo");
        expect(TestBed.inject(HeaderContext).value()?.backLink).toBe("/grupo");
        expect(TestBed.inject(HeaderContext).value()?.action).toBeUndefined();
    });

    it("cada bloque muestra su esqueleto con aria-busy mientras carga", async () => {
        const env = await setup();
        await flushGroups(env);
        expect(env.el.querySelector("#saldos-por-pares")?.getAttribute("aria-busy")).toBe("true");
        expect(sectionOf(env, PLAN).getAttribute("aria-busy")).toBe("true");
        expect(sectionOf(env, LIST).getAttribute("aria-busy")).toBe("true");
        expect(env.el.querySelectorAll("zx-settlements-skeleton").length).toBeGreaterThanOrEqual(3);
        await answer(env, listTable());
        expect(env.el.querySelector("[aria-busy='true']")).toBeNull();
    });

    it("mientras ActiveGroup carga muestra el esqueleto de la página y no los bloques", async () => {
        const env = await setup();
        expect(env.el.querySelector("zx-settlements-skeleton")).not.toBeNull();
        expect(env.el.querySelector("zx-pair-balances")).toBeNull();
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

    it("sin hogar muestra «Todavía no tienes un hogar» con el enlace a /grupo y no pide nada del hogar", async () => {
        const env = await setup();
        await flushGroups(env, []);
        expect(env.el.textContent).toContain("Todavía no tienes un hogar");
        const link = links(env).find((a) => text(a) === "Ir a Grupo familiar");
        expect(link?.getAttribute("href")).toBe("/grupo");
        expect(env.http.match((r) => r.url.includes("/grupos/") || r.url.includes("/liquidaciones"))).toHaveLength(0);
    });

    it("los bloques vacíos dicen su vacío", async () => {
        const env = await openList(
            {},
            {
                direct: { body: { data: [] } },
                plan: { body: { data: [] } },
                list: { body: settlementPage([]) },
            },
        );
        expect(env.el.textContent).toContain("No hay saldos pendientes entre personas");
        expect(text(query(env.el, "[data-testid='plan-empty']"))).toBe("Todos están al corriente");
        expect(env.el.querySelector("[data-testid='plan-headline']")).toBeNull();
        expect(env.el.textContent).toContain("No hay liquidaciones pendientes");
    });

    it.each([
        ["direct", "#saldos-por-pares"],
        ["plan", `section[aria-label='${PLAN}']`],
        ["list", `section[aria-label='${LIST}']`],
    ])(
        "si %s falla con 500 solo ese bloque muestra el error y su «Reintentar» repite solo su consulta",
        async (key, selector) => {
            const env = await openList({}, { [key]: { fail: 500 } });
            const block = query(env.el, selector);
            expect(block.querySelector("zx-error-state")).not.toBeNull();
            for (const other of [
                "#saldos-por-pares",
                `section[aria-label='${PLAN}']`,
                `section[aria-label='${LIST}']`,
            ]) {
                if (other !== selector) {
                    expect(query(env.el, other).querySelector("zx-error-state")).toBeNull();
                }
            }
            const retry = [...block.querySelectorAll("button")].find((b) => text(b) === "Reintentar");
            retry?.click();
            await settle(env.fixture);
            const seen = await answer(env, listTable());
            const requested = Object.entries(seen)
                .filter(([, requests]) => requests.length > 0)
                .map(([name]) => name);
            expect(requested).toEqual([key]);
            expect(query(env.el, selector).querySelector("zx-error-state")).toBeNull();
        },
    );

    it("«Actualizar» pide una vez cada bloque y no oculta lo que ya se ve", async () => {
        const env = await openList();
        refresh(env).click();
        await settle(env.fixture);
        expect(env.el.querySelector("[data-testid='pair-row']")).not.toBeNull();
        expect(env.el.querySelector("zx-settlements-skeleton")).toBeNull();
        expect(refresh(env).getAttribute("aria-busy")).toBe("true");
        const seen = await answer(env, listTable());
        expect(Object.fromEntries(Object.entries(seen).map(([key, value]) => [key, value.length]))).toEqual({
            direct: 1,
            plan: 1,
            list: 1,
            members: 0,
        });
        expect(refresh(env).getAttribute("aria-busy")).toBeNull();
    });

    it("un segundo clic con pedidos en vuelo no duplica nada", async () => {
        const env = await openList();
        refresh(env).click();
        refresh(env).click();
        await settle(env.fixture);
        const seen = await answer(env, listTable());
        expect(seen["direct"]).toHaveLength(1);
        expect(seen["plan"]).toHaveLength(1);
        expect(seen["list"]).toHaveLength(1);
    });

    it("abrir de nuevo la pantalla pide otra vez cada bloque", async () => {
        const env = await openList();
        await env.harness.navigateByUrl("/grupo");
        await env.harness.navigateByUrl("/liquidaciones");
        await settle(env.fixture);
        const seen = await answer(env, listTable());
        expect(seen["direct"]).toHaveLength(1);
        expect(seen["plan"]).toHaveLength(1);
        expect(seen["list"]).toHaveLength(1);
    });

    it("al cambiar de hogar pide con el otro grupo y no deja ver lo del anterior", async () => {
        const other = group({ id: OTHER_GROUP_ID, name: "Vacaciones" });
        const env = await setup();
        await flushGroups(env, [group(), other]);
        await answer(env, listTable());
        TestBed.inject(ActiveGroup).select(OTHER_GROUP_ID);
        TestBed.tick();
        await settle(env.fixture);
        expect(env.el.querySelector("[data-testid='pair-row']")).toBeNull();
        expect(env.el.querySelector("zx-settlements-skeleton")).not.toBeNull();
        const base = `/api/v1/grupos/${OTHER_GROUP_ID}`;
        env.http.expectOne(`${base}/balance`).flush({ data: [] });
        env.http.expectOne(`${base}/deudas`).flush({ data: [] });
        const list = env.http.expectOne((r) => r.url === "/api/v1/liquidaciones");
        expect(list.request.params.get("grupo")).toBe(OTHER_GROUP_ID);
        expect(list.request.params.get("page")).toBe("1");
        list.flush(settlementPage([]));
        env.http.match((r) => r.url.includes("/miembros"));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='settlements-kicker']"))).toBe("Hogar · Vacaciones");
    });

    it("un 403 de «balance» descarta el hogar y pasa al siguiente o a «sin hogar»", async () => {
        const env = await openList({}, { direct: { fail: 403, code: "forbidden" } });
        expect(env.el.textContent).toContain("Todavía no tienes un hogar");
    });

    it("al cambiar de usuario el estado se reinicia antes de mostrar nada", async () => {
        const env = await openList();
        env.auth.user.set({ ...env.auth.user(), id: LUIS_ID, name: "Luis" });
        TestBed.tick();
        await settle(env.fixture);
        expect(env.el.querySelector("[data-testid='pair-row']")).toBeNull();
        expect(env.el.querySelector("zx-settlements-skeleton")).not.toBeNull();
        env.http.match(() => true);
    });

    it("muestra la nota de solo lectura al lector del grupo y al lector global, no a los demás", async () => {
        const reader = await openList(as("rea"));
        expect(text(query(reader.el, "[data-testid='read-only-note']"))).toBe(
            "Tu rol en este hogar es de solo lectura: puedes consultar, no registrar pagos.",
        );
        resetBody();
        const global = await openList({ ...as("mariana"), role: "READER" });
        expect(global.el.querySelector("[data-testid='read-only-note']")).not.toBeNull();
        resetBody();
        const member = await openList(as("mariana"));
        expect(member.el.querySelector("[data-testid='read-only-note']")).toBeNull();
    });
});

describe("saldos por pares (R3)", () => {
    it("tres filas en el orden del servidor con el monto en formato", async () => {
        const env = await openList(as("rea"));
        expect(sentences(env)).toEqual(["Mariana debe a Ana", "Luis debe a Ana", "Mariana debe a Luis"]);
        expect([...env.el.querySelectorAll("[data-testid='pair-amount']")].map(text)).toEqual([
            "$40.00",
            "$40.00",
            "$15.00",
        ]);
        expect(env.el.querySelector("ul[aria-label='Saldos directos entre personas']")).not.toBeNull();
    });

    it("conjuga por parte cuando la sesión es deudora y ofrece «Saldar» solo donde ella debe", async () => {
        const env = await openList(as("mariana"));
        expect(sentences(env)).toEqual(["Debes a Ana", "Luis debe a Ana", "Debes a Luis"]);
        expect(settleLinks(env)).toHaveLength(2);
        const hrefs = settleLinks(env).map((a) => a.getAttribute("href"));
        expect(hrefs).toEqual([
            `/liquidaciones(modal:liquidacion/nueva;de=${MARIANA_ID};a=${ANA_ID})`,
            `/liquidaciones(modal:liquidacion/nueva;de=${MARIANA_ID};a=${LUIS_ID})`,
        ]);
    });

    it("conjuga «te debe» cuando la sesión es acreedora y la acreedora sin gestión solo ve «Lo registra»", async () => {
        const env = await openList(as("ana"), { members: { body: { data: RASO } } });
        expect(sentences(env)).toEqual(["Mariana te debe", "Luis te debe", "Mariana debe a Luis"]);
        expect(settleLinks(env)).toHaveLength(0);
        expect([...env.el.querySelectorAll("[data-testid='pair-waits']")].map(text)).toEqual([
            "Lo registra Mariana",
            "Lo registra Luis",
        ]);
    });

    it("la administradora del grupo ve «Saldar» en todas las filas", async () => {
        const env = await openList(as("ana"));
        expect(settleLinks(env)).toHaveLength(3);
        expect(env.el.querySelector("[data-testid='pair-waits']")).toBeNull();
    });

    it("Luis es deudor de una fila y acreedor de otra", async () => {
        const env = await openList(as("luis"));
        expect(sentences(env)).toEqual(["Mariana debe a Ana", "Debes a Ana", "Mariana te debe"]);
        expect(settleLinks(env)).toHaveLength(1);
        expect(text(query(env.el, "[data-testid='pair-waits']"))).toBe("Lo registra Mariana");
    });

    it("el lector no ve acciones ni notas de espera", async () => {
        const env = await openList(as("rea"));
        expect(settleLinks(env)).toHaveLength(0);
        expect(env.el.querySelector("[data-testid='pair-waits']")).toBeNull();
    });

    it("el tercero miembro sin gestión no ve acciones", async () => {
        const env = await openList(as("luis"), {
            direct: { body: { data: [{ debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 4000 }] } },
        });
        expect(settleLinks(env)).toHaveLength(0);
    });

    it("no calcula ni netea: muestra las cifras del servidor aunque no cuadren", async () => {
        const env = await openList(as("rea"), {
            direct: {
                body: {
                    data: [
                        { debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 4000 },
                        { debtorId: ANA_ID, creditorId: MARIANA_ID, amountInCents: 1000 },
                    ],
                },
            },
        });
        expect([...env.el.querySelectorAll("[data-testid='pair-amount']")].map(text)).toEqual(["$40.00", "$10.00"]);
    });
});

describe("plan mínimo (R4)", () => {
    it("titular, filas, marcas y la nota fija del sondeo", async () => {
        const env = await openList(as("rea"));
        expect(text(query(env.el, "[data-testid='plan-headline']"))).toBe("2 transferencias");
        expect(planRows(env)).toHaveLength(2);
        expect([...env.el.querySelectorAll("[data-testid='plan-pair']")].map(text)).toEqual([
            "Mariana → Ana",
            "Luis → Ana",
        ]);
        expect([...env.el.querySelectorAll("[data-testid='plan-amount']")].map(text)).toEqual(["$55.00", "$25.00"]);
        expect([...env.el.querySelectorAll("[data-testid='plan-mark']")].map(text)).toEqual([
            "Saldo directo parcial: $40.00",
            "Se puede saldar directamente",
        ]);
        expect(text(query(env.el, "[data-testid='plan-note']"))).toBe(
            "Es un plan sugerido para saldar con pocas transferencias. Solo se pueden registrar pagos entre personas que tienen saldo directo; el plan se recalcula después de cada pago.",
        );
    });

    it("la deudora ve «Saldar $40.00» con el monto parcial, el aviso y el monto en el enlace", async () => {
        const env = await openList(as("mariana"));
        const [button] = planSettle(env);
        expect(text(button)).toBe("Saldar $40.00");
        expect(button.getAttribute("href")).toBe(
            `/liquidaciones(modal:liquidacion/nueva;de=${MARIANA_ID};a=${ANA_ID};monto=4000)`,
        );
        expect(text(query(env.el, "[data-testid='plan-partial-hint']"))).toBe(
            "Salda ahora lo que tiene saldo directo; el resto del plan cambiará al registrarlo.",
        );
        expect(planSettle(env)).toHaveLength(1);
    });

    it("Luis ve «Saldar $25.00» con el monto del plan y sin aviso de parcial", async () => {
        const env = await openList(as("luis"));
        const [button] = planSettle(env);
        expect(text(button)).toBe("Saldar $25.00");
        expect(button.getAttribute("href")).toBe(
            `/liquidaciones(modal:liquidacion/nueva;de=${LUIS_ID};a=${ANA_ID};monto=2500)`,
        );
        expect(env.el.querySelector("[data-testid='plan-partial-hint']")).toBeNull();
    });

    it("la acreedora sin gestión no tiene acción y ve «Lo registra …»", async () => {
        const env = await openList(as("ana"), { members: { body: { data: RASO } } });
        expect(planSettle(env)).toHaveLength(0);
        expect([...env.el.querySelectorAll("[data-testid='plan-waits']")].map(text)).toEqual([
            "Lo registra Mariana",
            "Lo registra Luis",
        ]);
    });

    it("el triángulo no ofrece botón y remite a los saldos por pares con un ancla", async () => {
        const env = await openList(as("mariana"), {
            plan: { body: { data: trianglePlan() } },
            direct: { body: { data: triangleDirect() } },
        });
        expect(planSettle(env)).toHaveLength(0);
        expect(text(query(env.el, "[data-testid='plan-mark']"))).toBe("Sin saldo directo: se salda en pasos");
        expect(text(query(env.el, "[data-testid='plan-steps']"))).toContain(
            "Este pago no se puede registrar tal cual: salda primero tus saldos por pares.",
        );
        const planSection = sectionOf(env, PLAN);
        const anchor = [...planSection.querySelectorAll("a")].find((a) => text(a) === "Ver saldos por pares");
        expect(anchor?.getAttribute("href")).toBe("#saldos-por-pares");
        expect(planSection.querySelectorAll("button")).toHaveLength(0);
        const target = query(env.el, "#saldos-por-pares");
        const scroll = vi.fn();
        target.scrollIntoView = scroll;
        anchor?.click();
        expect(scroll).toHaveBeenCalledOnce();
        expect(document.activeElement?.id).toBe("pairs-heading");
    });

    it("el administrador ofrece «Saldar» en las filas con saldo directo y nunca en las de ninguno", async () => {
        const env = await openList(as("ana"));
        expect(planSettle(env).map(text)).toEqual(["Saldar $40.00", "Saldar $25.00"]);
        resetBody();
        const triangle = await openList(as("ana"), {
            plan: { body: { data: trianglePlan() } },
            direct: { body: { data: triangleDirect() } },
        });
        expect(planSettle(triangle)).toHaveLength(0);
        expect(sectionOf(triangle, PLAN).querySelectorAll("button")).toHaveLength(0);
    });

    it("el lector no ve acciones de pago", async () => {
        const env = await openList(as("rea"));
        expect(planSettle(env)).toHaveLength(0);
        expect(env.el.querySelector("[data-testid='plan-waits']")).toBeNull();
    });

    it("el titular va en singular con una sola transferencia", async () => {
        const one = await openList(as("rea"), { plan: { body: { data: planPayments().slice(1) } } });
        expect(text(query(one.el, "[data-testid='plan-headline']"))).toBe("1 transferencia");
    });

    it("si «balance» falla ninguna fila ofrece acción y se avisa que no se pudo comprobar", async () => {
        const env = await openList(as("mariana"), { direct: { fail: 500 } });
        expect(planRows(env)).toHaveLength(2);
        expect(planSettle(env)).toHaveLength(0);
        expect(env.el.querySelector("[data-testid='plan-mark']")).toBeNull();
        expect(text(query(sectionOf(env, PLAN), "zx-alert"))).toContain(
            "No se pudo comprobar qué pagos se pueden saldar directamente.",
        );
    });

    it("no altera el monto que dijo el servidor", async () => {
        const env = await openList(as("mariana"), {
            direct: { body: { data: [{ debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 99_999 }] } },
        });
        expect(text(query(env.el, "[data-testid='plan-amount']"))).toBe("$55.00");
        expect(text(planSettle(env)[0])).toBe("Saldar $55.00");
    });

    it("«deudas» con 500 muestra el error del bloque y deja los demás intactos", async () => {
        const env = await openList(as("rea"), { plan: { fail: 500 } });
        expect(sectionOf(env, PLAN).querySelector("zx-error-state")).not.toBeNull();
        expect(pairRows(env)).toHaveLength(3);
        expect(env.el.querySelector("[data-testid='settlement-link']")).not.toBeNull();
    });
});

describe("permisos, privacidad y frescura (R11, R12)", () => {
    it("el conjunto de URLs pedidas no incluye cuentas, movimientos, tablero ni sesión", async () => {
        const env = await openList(as("ana"));
        const asked = env.urls.map((url) => url.split("?")[0]);
        expect(asked.length).toBeGreaterThan(3);
        for (const url of asked) {
            expect(url).not.toMatch(/\/(cuentas|movimientos|tablero|auth)(\/|$)/);
        }
        const allowed = [
            /\/liquidaciones$/,
            /\/grupos\/[^/]+\/(balance|deudas)$/,
            /\/grupohogares\/[^/]+\/miembros$/,
            /\/grupohogares$/,
        ];
        for (const url of asked) {
            expect(allowed.some((pattern) => pattern.test(url))).toBe(true);
        }
    });

    it("no guarda datos de liquidaciones en localStorage", async () => {
        const spy = vi.spyOn(Storage.prototype, "setItem");
        await openList(as("ana"));
        expect(spy.mock.calls.filter(([key]) => /liquid|settle|balance/i.test(key))).toHaveLength(0);
        spy.mockRestore();
    });

    it("todos los miembros ven la misma lista de liquidaciones del hogar", async () => {
        const rea = await openList(as("rea"));
        const count = rea.el.querySelectorAll("[data-testid='settlement-link']").length;
        resetBody();
        const mariana = await openList(as("mariana"));
        expect(count).toBe(5);
        expect(mariana.el.querySelectorAll("[data-testid='settlement-link']")).toHaveLength(count);
    });

    it("movimiento: filas escalonadas y el importe se anima cuando cambia", async () => {
        const env = await openList(as("rea"));
        const rows = pairRows(env);
        expect(rows.every((row) => row.classList.contains("zx-item-in"))).toBe(true);
        expect(rows.map((row) => row.style.getPropertyValue("--zx-index"))).toEqual(["0", "1", "2"]);
        refresh(env).click();
        await settle(env.fixture);
        await answer(env, listTable(), {
            direct: { body: { data: [{ debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 1000 }] } },
        });
        const amount = query(env.el, "[data-testid='pair-amount']");
        expect(text(amount)).toBe("$10.00");
        expect(amount.classList.contains("zx-value-flash")).toBe(true);
    });
});

describe("nombres (R13)", () => {
    it("sin nombre conocido usa «Miembro ·xxxx» con avatar neutro de iniciales hexadecimales, y «Tú» para la sesión", async () => {
        const env = await openList({ ...as("rea"), names: false });
        expect(sentences(env)[0]).toBe("Miembro ·7a8b debe a Miembro ·a1b2");
        const avatar = query(pairRows(env)[0], "zx-avatar");
        expect(avatar.classList.contains("bg-surface-container")).toBe(true);
        expect(avatar.textContent.trim()).toBe("7A");
        resetBody();
        const withNames = await openList(as("rea"));
        expect(query(pairRows(withNames)[0], "zx-avatar").textContent.trim()).toBe("M");
    });

    it("la frase móvil acorta al acreedor a «·xxxx» y conserva «te debe» y «Debes a»", async () => {
        const anonymous = await openList({ ...as("rea"), names: false });
        const mobile = (env: Pick<Env, "el">) =>
            [...env.el.querySelectorAll("[data-testid='pair-sentence-mobile']")].map((node) => text(node));
        expect(mobile(anonymous)[0]).toBe("Miembro ·7a8b debe a ·a1b2");
        resetBody();
        const mariana = await openList(as("mariana"));
        expect(mobile(mariana)).toEqual(["Debes a Ana", "Luis debe a Ana", "Debes a Luis"]);
        resetBody();
        const ana = await openList(as("ana"));
        expect(mobile(ana)[0]).toBe("Mariana te debe");
    });
});

describe("calca de saldos y plan (R16)", () => {
    it("cada par es una fila rounded-md con avatar de 32 px, importe mono y «Saldar» de 36 px en escritorio y 44 px en móvil", async () => {
        const env = await openList(as("ana"));
        const row = pairRows(env)[0];
        for (const name of ["rounded-md", "border", "bg-surface-container-low", "p-gutter-md", "items-center"]) {
            expect(row.classList.contains(name)).toBe(true);
        }
        const avatar = query(row, "zx-avatar");
        expect(avatar.classList.contains("w-8")).toBe(true);
        expect(avatar.classList.contains("text-label-sm")).toBe(true);
        const amount = query(row, "[data-testid='pair-amount']");
        for (const name of ["font-mono", "text-title-md", "font-medium", "tabular-nums"]) {
            expect(amount.classList.contains(name)).toBe(true);
        }
        const settle = query(row, "[data-testid='pair-settle']");
        expect(settle.classList.contains("md:min-h-9")).toBe(true);
        expect(settle.classList.contains("min-h-11")).toBe(true);
        expect(settle.classList.contains("rounded-full")).toBe(true);
        expect(settle.classList.contains("bg-primary")).toBe(true);
        expect(text(settle)).toBe("Saldar");
    });

    it("las secciones son tarjetas rounded-lg con p-md en móvil y p-lg en escritorio y llevan su aria-label", async () => {
        const env = await openList(as("ana"));
        for (const label of ["Saldos por pares", PLAN, LIST]) {
            const section = sectionOf(env, label);
            expect(section.classList.contains("rounded-lg")).toBe(true);
            expect(section.classList.contains("p-gutter-md")).toBe(true);
            expect(section.classList.contains("md:p-gutter-lg")).toBe(true);
        }
    });

    it("la fila del plan lleva la marca con icono, «Saldar $X» de 36 px y la leyenda parcial en label-sm", async () => {
        const env = await openList(as("mariana"));
        const row = planRows(env)[0];
        expect(row.classList.contains("rounded-md")).toBe(true);
        const mark = query(row, "[data-testid='plan-mark']");
        expect(mark.classList.contains("text-label-sm")).toBe(true);
        expect(mark.classList.contains("bg-warning-container")).toBe(true);
        expect(mark.querySelector(".material-symbols-outlined")?.textContent).toBe("hourglass_top");
        const settle = query(row, "[data-testid='plan-settle']");
        expect(settle.classList.contains("md:min-h-9")).toBe(true);
        expect(query(row, "[data-testid='plan-partial-hint']").classList.contains("text-label-sm")).toBe(true);
        expect(query(env.el, "[data-testid='plan-note']").classList.contains("text-label-sm")).toBe(true);
    });

    it("la frase de saldos y el par del plan cortan palabras largas y las columnas pueden encogerse", async () => {
        const env = await openList(as("rea"));
        for (const testid of ["pair-sentence", "plan-pair"]) {
            expect(query(env.el, `[data-testid='${testid}']`).classList.contains("[overflow-wrap:anywhere]")).toBe(
                true,
            );
        }
        expect(query(env.el, "zx-pair-balances").classList.contains("min-w-0")).toBe(true);
        expect(query(env.el, "zx-settle-plan").classList.contains("min-w-0")).toBe(true);
    });
});
