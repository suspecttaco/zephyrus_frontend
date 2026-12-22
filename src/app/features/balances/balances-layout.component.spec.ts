import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { group, GROUP_ID, OTHER_GROUP_ID } from "@app/core/groups/group-fixtures";
import { HeaderContext } from "@app/shared";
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
    it("muestra el kicker del hogar, el h1 y la descripción completa con el nombre del hogar", async () => {
        const env = await open();
        expect(text(query(env.el, "h1"))).toBe("Balances y plan");
        expect(text(query(env.el, "[data-testid='balances-kicker']"))).toBe("Hogar · Familia Gómez");
        expect(text(query(env.el, "[data-testid='help']"))).toBe(
            "Sin cuentas privadas visibles. Quién tiene saldo a favor o en contra en Familia Gómez y transferencias mínimas para saldar.",
        );
    });

    it("la apertura calca el mockup: título solo para lectores en móvil, h2 visual y «Actualizar» solo en escritorio", async () => {
        const env = await open();
        const opening = query(env.el, "[data-testid='balances-opening']");
        expect(opening.classList.contains("rounded-lg")).toBe(true);
        expect(opening.classList.contains("md:p-gutter-xl")).toBe(true);
        expect(query(opening, "h1").classList.contains("max-md:sr-only")).toBe(true);
        expect(query(opening, "h2").classList.contains("text-display-lg-mobile")).toBe(true);
        expect(query(opening, "h2").classList.contains("md:hidden")).toBe(true);
        const refreshButton = refresh(env);
        expect(text(refreshButton)).toBe("Actualizar");
        expect(refreshButton.classList.contains("max-md:hidden")).toBe(true);
    });

    it("la barra de dos enlaces es la píldora del mockup y reemplaza a zx-tabs", async () => {
        const env = await open();
        expect(env.el.querySelector("zx-tabs")).toBeNull();
        const bar = query(env.el, "[data-testid='section-tabs']");
        expect(bar.classList.contains("grid-cols-2")).toBe(true);
        expect(bar.classList.contains("rounded-full")).toBe(true);
        expect(bar.classList.contains("p-1")).toBe(true);
        const active = tab(env, "Balances y plan");
        expect(active.classList.contains("bg-surface")).toBe(true);
        expect(active.classList.contains("shadow-sm")).toBe(true);
        expect(active.getAttribute("aria-current")).toBe("page");
        expect(active.getAttribute("href")).toBe("/balances");
        const other = tab(env, "Mi parte");
        expect(other.classList.contains("shadow-sm")).toBe(false);
        expect(other.getAttribute("aria-current")).toBeNull();
        expect(other.getAttribute("href")).toBe("/balances/mi-parte");
        expect(other.classList.contains("min-h-11")).toBe(true);
        expect(other.classList.contains("md:py-2")).toBe(true);
    });

    it("la cabecera móvil lleva el regreso a Hogar, el título y «Actualizar» como botón de icono", async () => {
        const env = await open();
        const header = TestBed.inject(HeaderContext).value();
        expect(header).toMatchObject({
            title: "Balances y plan",
            backLabel: "Volver a hogar",
            backLink: `/grupo/${GROUP_ID}`,
            action: { label: "Actualizar", icon: "refresh" },
        });
        header?.action?.run?.();
        await settle(env.fixture);
        const urls = env.http.match(() => true).map((r) => r.request.url);
        expect(urls.sort()).toEqual([URLS.direct, URLS.nets, URLS.plan, URLS.summary].sort());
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

    it("las flechas mueven el foco entre pestañas sin navegar y solo la activa entra por Tab", async () => {
        const env = await open();
        const main = tab(env, "Balances y plan");
        const mine = tab(env, "Mi parte");
        expect(main.getAttribute("tabindex")).toBe("0");
        expect(mine.getAttribute("tabindex")).toBe("-1");
        main.focus();
        main.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
        expect(document.activeElement).toBe(mine);
        expect(env.router.url).toBe("/balances");
        mine.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
        expect(document.activeElement).toBe(main);
        main.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }));
        expect(document.activeElement).toBe(mine);
        mine.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }));
        expect(document.activeElement).toBe(main);
    });

    it("«Volver al grupo» va antes de la apertura y lleva al panel del hogar activo, en las dos pestañas", async () => {
        const env = await open();
        const back = query(env.el, "[data-testid='back-to-group']");
        expect(back.getAttribute("href")).toBe(`/grupo/${GROUP_ID}`);
        expect(text(back)).toBe("Volver al grupo");
        expect(back.compareDocumentPosition(query(env.el, "[data-testid='balances-opening']"))).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING,
        );
        await env.router.navigateByUrl("/balances/mi-parte");
        await settle(env.fixture);
        expect(query(env.el, "[data-testid='back-to-group']").getAttribute("href")).toBe(`/grupo/${GROUP_ID}`);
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
        expect(env.el.querySelector("zx-balances-skeleton")).not.toBeNull();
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
        const link = query(env.el, "a[href='/grupo']:not([data-testid='back-to-group'])");
        expect(text(link)).toBe("Ir a Grupo familiar");
        expect(query(env.el, "[data-testid='back-to-group']").getAttribute("href")).toBe("/grupo");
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
