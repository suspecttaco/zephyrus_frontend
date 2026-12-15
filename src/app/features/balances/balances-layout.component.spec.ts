import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { group, OTHER_GROUP_ID } from "@app/core/groups/group-fixtures";
import { query } from "@app/testing/dom";
import {
    answer,
    buttons,
    flushGroups,
    GROUPS_URL,
    open,
    resetBody,
    settle,
    setup,
    text,
    URLS,
    type Env,
} from "./balances-testing";

afterEach(resetBody);

const tab = (env: Env, label: string) =>
    [...env.el.querySelectorAll("[role='tab']")].find((t) => text(t) === label) as HTMLElement;
const refresh = (env: Env) => query(env.el, "[data-testid='refresh']");

describe("BalancesLayoutComponent: marco", () => {
    it("muestra el h1, la ayuda con el nombre del hogar y el subtítulo", async () => {
        const env = await open();
        expect(text(query(env.el, "h1"))).toBe("Balances y plan");
        expect(text(query(env.el, "[data-testid='help']"))).toBe(
            "Quién tiene saldo a favor o en contra en Familia Gómez y transferencias mínimas para saldar.",
        );
        expect(env.el.textContent).toContain("Sin cuentas privadas visibles.");
    });

    it("las dos pestañas siguen a la URL en ambos sentidos", async () => {
        const env = await open();
        expect(tab(env, "Balances y plan").getAttribute("aria-selected")).toBe("true");
        expect(tab(env, "Mi parte").getAttribute("aria-selected")).toBe("false");
        tab(env, "Mi parte").click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/balances/mi-parte");
        expect(tab(env, "Mi parte").getAttribute("aria-selected")).toBe("true");
        await env.router.navigateByUrl("/balances");
        await settle(env.fixture);
        expect(tab(env, "Balances y plan").getAttribute("aria-selected")).toBe("true");
        await env.router.navigateByUrl("/balances/mi-parte?origen=PAYMENT");
        await settle(env.fixture);
        expect(tab(env, "Mi parte").getAttribute("aria-selected")).toBe("true");
    });

    it("quien cambia de pestaña desde las pestañas conserva el foco en la pestaña elegida", async () => {
        const env = await open();
        tab(env, "Balances y plan").focus();
        tab(env, "Mi parte").click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/balances/mi-parte");
        expect(document.activeElement).toBe(tab(env, "Mi parte"));
    });

    it("el panel de pestañas lo describe la pestaña activa", async () => {
        const env = await open();
        const panel = query(env.el, "[role='tabpanel']");
        expect(panel.getAttribute("aria-labelledby")).toBe("balances-tab-balances");
        expect(query(env.el, "#balances-tab-balances").getAttribute("aria-controls")).toBe("balances-panel");
    });

    it("una ruta desconocida dentro de /balances vuelve a /balances", async () => {
        const env = await setup({ url: "/balances/otra" });
        expect(env.router.url).toBe("/balances");
    });

    it("pide los miembros del hogar una sola vez por hogar para la nota «Ya no es miembro»", async () => {
        const env = await setup();
        await flushGroups(env);
        const seen = await answer(env);
        expect(seen.members?.length).toBeGreaterThanOrEqual(1);
        expect(env.http.match(URLS.members)).toHaveLength(0);
    });
});

describe("BalancesLayoutComponent: estados globales", () => {
    it("mientras ActiveGroup carga muestra el esqueleto y no las pestañas", async () => {
        const env = await setup();
        expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
        expect(env.el.querySelector("[role='tablist']")).toBeNull();
        expect(env.el.querySelector("[data-testid='refresh']")).toBeNull();
        env.http.match((r) => r.url === GROUPS_URL);
    });

    it("con error de ActiveGroup muestra el error y «Reintentar» llama a refresh", async () => {
        const env = await setup();
        TestBed.tick();
        const [first] = env.http.match((r) => r.url === GROUPS_URL);
        first.flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        await settle(env.fixture);
        expect(env.el.querySelector("zx-error-state")).not.toBeNull();
        expect(env.el.querySelector("[role='tablist']")).toBeNull();
        const spy = vi.spyOn(TestBed.inject(ActiveGroup), "refresh");
        buttons(env)
            .find((b) => text(b) === "Reintentar")
            ?.click();
        expect(spy).toHaveBeenCalledOnce();
        env.http.match((r) => r.url === GROUPS_URL);
    });

    it("sin hogar muestra «Todavía no tienes un hogar» con enlace a /grupo y sin pedir nada del hogar", async () => {
        const env = await setup();
        await flushGroups(env, []);
        expect(text(env.el)).toContain("Todavía no tienes un hogar");
        const link = query(env.el, "a[href='/grupo']");
        expect(text(link)).toBe("Ir a Grupo familiar");
        expect(env.el.querySelector("[role='tablist']")).toBeNull();
        expect(env.http.match((r) => r.url.includes("/grupos/"))).toHaveLength(0);
    });
});

describe("BalancesLayoutComponent: «Actualizar»", () => {
    it("repite un pedido por bloque de la vista visible y ninguno de la oculta", async () => {
        const env = await open();
        refresh(env).click();
        await settle(env.fixture);
        const urls = env.http.match(() => true).map((r) => r.request.url);
        expect(urls.sort()).toEqual([URLS.direct, URLS.nets, URLS.plan, URLS.summary].sort());
    });

    it("en «Mi parte» repite el resumen personal y el detalle, nada de los balances", async () => {
        const env = await open({ url: "/balances/mi-parte" });
        await answer(env);
        refresh(env).click();
        await settle(env.fixture);
        const urls = env.http.match(() => true).map((r) => r.request.url.split("?")[0]);
        expect(urls.sort()).toEqual([URLS.detail, URLS.mine].sort());
    });

    it("dos clics con el primer pedido en vuelo generan un solo pedido por bloque y muestran aria-busy", async () => {
        const env = await open();
        refresh(env).click();
        await settle(env.fixture);
        expect(refresh(env).getAttribute("aria-busy")).toBe("true");
        refresh(env).click();
        await settle(env.fixture);
        const urls = env.http.match(() => true).map((r) => r.request.url);
        expect(urls).toHaveLength(4);
    });

    it("volver a abrir «Balances y plan» pide de nuevo un pedido por bloque, sin copias entre visitas", async () => {
        const env = await open();
        await env.router.navigateByUrl("/balances/mi-parte");
        await settle(env.fixture);
        await answer(env);
        await env.router.navigateByUrl("/balances");
        await settle(env.fixture);
        const urls = env.http.match(() => true).map((r) => r.request.url);
        expect(urls.sort()).toEqual([URLS.direct, URLS.nets, URLS.plan, URLS.summary].sort());
    });

    it("al terminar los pedidos el botón deja de estar ocupado", async () => {
        const env = await open();
        refresh(env).click();
        await settle(env.fixture);
        await answer(env);
        expect(refresh(env).getAttribute("aria-busy")).toBeNull();
    });
});

describe("BalancesLayoutComponent: cambio de hogar y de usuario", () => {
    const OTHER = group({ id: OTHER_GROUP_ID, name: "Zona norte" });

    it("al cambiar de hogar pide los datos del otro hogar y no deja ver los del anterior", async () => {
        const env = await open({ groups: [group(), OTHER] });
        expect(text(env.el)).toContain("+$80.00");
        TestBed.inject(ActiveGroup).select(OTHER_GROUP_ID);
        await settle(env.fixture);
        expect(text(env.el)).not.toContain("+$80.00");
        const urls = env.http.match((r) => r.url.includes("/grupos/")).map((r) => r.request.url);
        expect(urls.sort()).toEqual(
            ["balances", "balance", "deudas", "resumen"].map((p) => `${API_BASE}/${OTHER_GROUP_ID}/${p}`).sort(),
        );
        expect(text(query(env.el, "[data-testid='help']"))).toContain("Zona norte");
    });

    it("al cambiar de usuario el estado queda vacío antes de cargar", async () => {
        const env = await open();
        expect(text(env.el)).toContain("+$80.00");
        env.auth.user.update((user) => ({ ...user, id: "99999999-9999-4999-8999-999999999999" }));
        await settle(env.fixture);
        expect(text(env.el)).not.toContain("+$80.00");
    });
});

const API_BASE = "/api/v1/grupos";
