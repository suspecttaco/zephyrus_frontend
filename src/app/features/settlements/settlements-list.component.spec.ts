import { MARIANA_ID } from "@app/core/balances/balances-fixtures";
import { ANA_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import { oneOfEach, settlementIn, settlementPage } from "@app/core/settlements/settlements-fixtures";
import { query } from "@app/testing/dom";
import {
    answer,
    FOUR,
    listTable,
    openList,
    params,
    pick,
    resetBody,
    settle,
    text,
    type Env,
    type Replies,
} from "./settlements-testing";

afterEach(resetBody);

const RASO = FOUR.map((item) => (item.userId === ANA_ID ? { ...item, role: "MEMBER" as const } : item));

const rows = (env: Pick<Env, "el">) => [...env.el.querySelectorAll<HTMLElement>("[data-testid='settlement-link']")];
const tab = (env: Pick<Env, "el">, name: string) =>
    pick([...env.el.querySelectorAll<HTMLElement>("[role='tab']")], (node) => text(node) === name);
const chip = (env: Pick<Env, "el">, name: string) =>
    pick([...env.el.querySelectorAll<HTMLElement>("zx-chip-group button")], (node) => text(node) === name);

async function reload(env: Env, replies: Replies = {}) {
    await settle(env.fixture);
    return answer(env, listTable(), replies);
}

describe("lista de liquidaciones (R6)", () => {
    it("pide siempre grupo, pendiente=true, orden por fecha descendente y 20 por página, sin status", async () => {
        const env = await openList({ me: MARIANA_ID, name: "Mariana" });
        const [request] = env.seen["list"];
        expect(params(request)).toEqual({
            grupo: "dddddddd-dddd-4ddd-8ddd-dddddddd0001",
            pendiente: "true",
            sortBy: "createdAt",
            order: "desc",
            limit: "20",
            page: "1",
        });
        expect(request.request.params.has("status")).toBe(false);
    });

    it("una fila por liquidación con el par, la insignia de estado, las fechas y el monto", async () => {
        const env = await openList({ me: LUIS_ID, name: "Luis" });
        expect(rows(env)).toHaveLength(5);
        const [first] = rows(env);
        expect(text(query(first, "[data-testid='settlement-pair']"))).toBe("Mariana → Ana");
        expect(text(query(first, "zx-settlement-status"))).toBe("Calculada");
        expect(text(query(first, "[data-testid='settlement-amount']"))).toBe("$40.00");
        expect(first.getAttribute("href")).toMatch(/^\/liquidaciones\/11111111-1111-4111-8111-1111111111/);
        const review = rows(env)[2];
        expect(text(query(review, "[data-testid='settlement-dates']"))).toContain("Pago declarado el");
        expect(text(query(rows(env)[3], "[data-testid='settlement-dates']"))).toContain("Verificada el");
        expect(env.el.querySelectorAll("ul[aria-label='Liquidaciones del hogar']")).toHaveLength(1);
    });

    it("las fechas de declaración y verificación son absolutas aunque sean de hoy", async () => {
        const today = "2026-12-15T15:00:00.000Z";
        const env = await openList(
            {},
            {
                list: {
                    body: settlementPage([settlementIn("VERIFIED_SETTLED", { paidAt: today, verifiedAt: today })]),
                },
            },
        );
        const dates = text(query(env.el, "[data-testid='settlement-dates']"));
        expect(dates).toContain("Pago declarado el 15 dic 2026");
        expect(dates).toContain("Verificada el 15 dic 2026");
        expect(dates).not.toContain("el Hoy");
    });

    it("las filas entran escalonadas con el índice acotado", async () => {
        const many = Array.from({ length: 12 }, (_, i) =>
            settlementIn("NOTIFIED", { id: `11111111-1111-4111-8111-1111111120${String(i).padStart(2, "0")}` }),
        );
        const env = await openList({}, { list: { body: settlementPage(many) } });
        const items = [...env.el.querySelectorAll<HTMLElement>("ul[aria-label='Liquidaciones del hogar'] > li")];
        expect(items.map((item) => item.style.getPropertyValue("--zx-index"))).toEqual([
            "0",
            "1",
            "2",
            "3",
            "4",
            "5",
            "6",
            "7",
            "8",
            "8",
            "8",
            "8",
        ]);
    });

    it("«Te toca» sale solo donde la persona de la sesión puede dar el siguiente paso", async () => {
        const mariana = await openList({ me: MARIANA_ID, name: "Mariana" });
        expect([...mariana.el.querySelectorAll("[data-testid='your-turn']")].map(text)).toEqual([
            "Te toca declarar el pago",
        ]);
        resetBody();
        const luis = await openList({ me: LUIS_ID, name: "Luis" });
        expect(luis.el.querySelector("[data-testid='your-turn']")).toBeNull();
        resetBody();
        const ana = await openList({}, { members: { body: { data: RASO } } });
        expect([...ana.el.querySelectorAll("[data-testid='your-turn']")].map(text)).toEqual([
            "Te toca notificar",
            "Te toca verificar",
        ]);
    });

    it("las filas propias se resaltan con fondo y las ajenas no", async () => {
        const env = await openList({ me: LUIS_ID, name: "Luis" });
        expect(rows(env).every((row) => !row.classList.contains("bg-surface-container-low"))).toBe(true);
        resetBody();
        const own = await openList({ me: MARIANA_ID, name: "Mariana" });
        expect(rows(own).every((row) => row.classList.contains("bg-surface-container-low"))).toBe(true);
    });

    it("cambiar a «Cerradas» pide pendiente=false y deja la vista en la URL", async () => {
        const env = await openList();
        tab(env, "Cerradas").click();
        const seen = await reload(env);
        expect(env.router.url).toContain("vista=cerradas");
        expect(params(seen["list"][0])["pendiente"]).toBe("false");
        expect(tab(env, "Cerradas").getAttribute("aria-selected")).toBe("true");
    });

    it("«Las que pago» filtra por fromUserId y «Las que cobro» por toUserId, nunca juntos", async () => {
        const env = await openList();
        chip(env, "Las que pago").click();
        const paying = await reload(env);
        expect(params(paying["list"][0])["fromUserId"]).toBe(ANA_ID);
        expect(params(paying["list"][0])["toUserId"]).toBeUndefined();
        chip(env, "Las que cobro").click();
        const collecting = await reload(env);
        expect(params(collecting["list"][0])["toUserId"]).toBe(ANA_ID);
        expect(params(collecting["list"][0])["fromUserId"]).toBeUndefined();
        expect(env.router.url).toContain("participacion=cobro");
    });

    it("restaura filtros y página desde la URL", async () => {
        const env = await openList({ url: "/liquidaciones?vista=cerradas&participacion=pago&pagina=2" });
        const [request] = env.seen["list"];
        expect(params(request)).toMatchObject({ pendiente: "false", fromUserId: ANA_ID, page: "2" });
        expect(tab(env, "Cerradas").getAttribute("aria-selected")).toBe("true");
        expect(chip(env, "Las que pago").getAttribute("aria-pressed")).toBe("true");
    });

    it("la paginación aparece con más de una página y conserva el filtro al cambiar", async () => {
        const env = await openList(
            { url: "/liquidaciones?participacion=cobro" },
            { list: { body: settlementPage(oneOfEach(), { total: 45, totalPages: 3 }) } },
        );
        expect(env.el.querySelector("zx-pagination")).not.toBeNull();
        const next = [...env.el.querySelectorAll("zx-pagination button")].find((b) => text(b).includes("Siguiente"));
        (next as HTMLElement).click();
        const seen = await reload(env, {
            list: { body: settlementPage(oneOfEach(), { page: 2, total: 45, totalPages: 3 }) },
        });
        expect(env.router.url).toContain("pagina=2");
        expect(env.router.url).toContain("participacion=cobro");
        expect(params(seen["list"][0])["page"]).toBe("2");
    });

    it("sin más de una página no hay paginación", async () => {
        const env = await openList();
        expect(env.el.querySelector("zx-pagination")).toBeNull();
    });

    it("una página fuera de rango vuelve a la última sin dejar la anterior en el historial", async () => {
        const env = await openList(
            { url: "/liquidaciones?pagina=9" },
            { list: { body: settlementPage([], { page: 9, total: 25, totalPages: 2 }) } },
        );
        await settle(env.fixture);
        expect(env.router.url).toContain("pagina=2");
        env.http.match((r) => r.url === "/api/v1/liquidaciones");
    });

    it("sin pendientes muestra el vacío de pendientes; en cerradas, el de cerradas", async () => {
        const env = await openList({}, { list: { body: settlementPage([]) } });
        expect(env.el.textContent).toContain("No hay liquidaciones pendientes");
        tab(env, "Cerradas").click();
        await reload(env, { list: { body: settlementPage([]) } });
        expect(env.el.textContent).toContain("Todavía no hay liquidaciones cerradas");
    });

    it("con un filtro activo y sin resultados ofrece «Quitar filtro» que lo limpia", async () => {
        const env = await openList(
            { url: "/liquidaciones?participacion=pago" },
            { list: { body: settlementPage([]) } },
        );
        expect(env.el.textContent).toContain("Ninguna liquidación coincide con este filtro");
        const clear = [...env.el.querySelectorAll("button")].find((b) => text(b) === "Quitar filtro");
        clear?.click();
        const seen = await reload(env);
        expect(env.router.url).not.toContain("participacion");
        expect(params(seen["list"][0])["fromUserId"]).toBeUndefined();
    });

    it("la lista fallida muestra el error del bloque y «Reintentar» repite solo la lista", async () => {
        const env = await openList({}, { list: { fail: 500 } });
        const panel = query(env.el, "[role='tabpanel']");
        expect(panel.querySelector("zx-error-state")).not.toBeNull();
        [...panel.querySelectorAll("button")].find((b) => text(b) === "Reintentar")?.click();
        const seen = await reload(env);
        expect(seen["list"]).toHaveLength(1);
        expect(seen["direct"]).toHaveLength(0);
    });

    it("pestañas y filtro son accesibles: tablist, aria-selected y panel enlazado", async () => {
        const env = await openList();
        expect(env.el.querySelector("[role='tablist']")?.getAttribute("aria-label")).toBe(
            "Estado de las liquidaciones",
        );
        const panel = query(env.el, "[role='tabpanel']");
        expect(panel.getAttribute("aria-labelledby")).toBe("settlements-tab-pendientes");
        expect(tab(env, "Pendientes").getAttribute("aria-controls")).toBe(panel.id);
    });
});
