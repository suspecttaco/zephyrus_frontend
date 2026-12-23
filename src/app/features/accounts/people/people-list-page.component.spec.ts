import { TestBed } from "@angular/core/testing";
import { formatMoney } from "@app/shared";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import { archivedContact, contactPage, contacts, emptySummary, summary, SOFIA_ID, ANA_ID } from "./people-fixtures";
import {
    type Logged,
    allById,
    button,
    byId,
    fill,
    open,
    resetBody,
    serve,
    setup,
    settle,
    text,
    links,
} from "./people-testing";

afterEach(resetBody);

const listCalls = (seen: Logged[]) => seen.filter((item) => item.path === "/contactos");

describe("lista de contactos", () => {
    it("pide activas por nombre ascendente, 20 por página, y el resumen una vez", async () => {
        const env = await open("/contactos");
        const lists = listCalls(env.seen);
        expect(lists).toHaveLength(1);
        expect(lists[0]?.params).toEqual({ estado: "ACTIVE", sortBy: "name", order: "asc", limit: "20", page: "1" });
        expect(env.seen.filter((item) => item.path === "/deudas-personales/resumen")).toHaveLength(1);
        expect(env.seen.every((item) => item.method === "GET")).toBe(true);
    });

    it("el marco muestra h1, ayuda, nota de que no son usuarios y el resumen", async () => {
        const env = await open("/contactos");
        expect(text(env.el.querySelector("h1"))).toBe("Contactos");
        expect(text(byId(env, "people-kicker"))).toBe("Agenda personal");
        expect(text(byId(env, "contacts-note"))).toContain("no son usuarios de Zephyrus");
        expect(text(byId(env, "summary-total"))).toContain(formatMoney(149_000));
        expect(text(byId(env, "summary-count"))).toBe("3 deudas abiertas");
        expect(byId(env, "summary-due-now")).toBeNull();
    });

    it("«Exigible ahora» aparece solo cuando difiere del total", async () => {
        const env = await open("/contactos", {}, (request) =>
            request.request.url.endsWith("/resumen") ? { body: summary({ dueNowInCents: 109_000 }) } : undefined,
        );
        expect(text(byId(env, "summary-due-now"))).toContain(formatMoney(109_000));
    });

    it("cada fila: contacto con deuda muestra monto y número de deudas; sin deuda dice «Al día»", async () => {
        const env = await open("/contactos");
        const rows = allById(env, "person-item");
        expect(rows).toHaveLength(3);
        expect(text(rows[0])).toContain("Sofía Ramírez");
        expect(text(rows[0])).toContain("sofia@example.com");
        expect(text(rows[0]?.querySelector('[data-testid="person-amount"]'))).toContain(formatMoney(89_000));
        expect(text(rows[0])).toContain("2 deudas");
        expect(text(rows[1])).toContain("Al día");
        const view = rows[0]?.querySelector<HTMLAnchorElement>('[data-testid="view-person"]');
        expect(view?.getAttribute("href")).toBe(`/contactos/${SOFIA_ID}`);
        expect(view?.getAttribute("aria-label")).toBe("Ver deudas de Sofía Ramírez");
        const register = rows[1]?.querySelector<HTMLAnchorElement>('[data-testid="register-debt-person"]');
        expect(register?.getAttribute("href")).toContain(`persona=${ANA_ID}`);
    });

    it("el resumen fallido no marca a nadie como «Al día»", async () => {
        const env = await open("/contactos", {}, (request) =>
            request.request.url.endsWith("/resumen") ? { fail: 500 } : undefined,
        );
        expect(allById(env, "person-up-to-date")).toHaveLength(0);
        expect(text(env.el)).toContain("No pudimos cargar el resumen.");
        expect(allById(env, "person-item")).toHaveLength(3);
    });

    it("sin contactos: vacío con el botón de agregar", async () => {
        const env = await open("/contactos", {}, (request) => {
            if (request.request.url.endsWith("/contactos")) {
                return { body: contactPage([]) };
            }
            return request.request.url.endsWith("/resumen") ? { body: emptySummary() } : undefined;
        });
        expect(text(env.el)).toContain("Todavía no registras contactos");
        expect(byId(env, "empty-add-person")?.getAttribute("href")).toBe("/contactos(modal:contacto/nuevo)");
        expect(text(byId(env, "summary-total"))).toBe("$0.00");
        expect(text(byId(env, "summary-count"))).toBe("0 deudas abiertas");
    });

    it("con búsqueda sin resultados ofrece quitarla; la búsqueda llega a la URL tras 300 ms", async () => {
        const env = await open("/contactos");
        fill(env, "Buscar", "zzz");
        expect(env.router.url).toBe("/contactos");
        await new Promise((resolve) => setTimeout(resolve, 350));
        const seen = await serve(env, (request) =>
            request.request.url.endsWith("/contactos") ? { body: contactPage([]) } : undefined,
        );
        expect(env.router.url).toContain("buscar=zzz");
        expect(listCalls(seen).at(-1)?.params["buscar"]).toBe("zzz");
        expect(text(byId(env, "people-empty"))).toBe("No hay contactos que coincidan con este filtro.");
        button(env, "Quitar búsqueda").click();
        await serve(env);
        expect(env.router.url).not.toContain("buscar");
    });

    it("archivadas: chip, estado en la consulta y «Restaurar» con insignia", async () => {
        const env = await open("/contactos?estado=archivadas");
        const row = allById(env, "person-item")[0];
        expect(text(row)).toContain("Mario Vega");
        expect(text(row)).toContain("Archivado");
        expect(button(env, "Restaurar")).toBeTruthy();
        expect(listCalls(env.seen)[0]?.params["estado"]).toBe("ARCHIVED");
    });

    it("una página fuera de rango se acota a la última sin quedarse en blanco", async () => {
        const env = await open("/contactos?pagina=9", {}, (request) =>
            request.request.url.endsWith("/contactos")
                ? { body: contactPage(contacts(), { page: 9, totalPages: 2 }) }
                : undefined,
        );
        TestBed.tick();
        await settle(env.fixture);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(env.router.url).toContain("pagina=2");
    });

    it("un error de la lista se reintenta sin tocar el resumen", async () => {
        let first = true;
        const env = await open("/contactos", {}, (request) => {
            if (request.request.url.endsWith("/contactos") && first) {
                first = false;
                return { fail: 500 };
            }
            return undefined;
        });
        expect(text(env.el)).toContain("No pudimos");
        button(env, "Reintentar").click();
        const seen = await serve(env);
        expect(listCalls(seen)).toHaveLength(1);
        expect(seen.filter((item) => item.path.endsWith("/resumen"))).toHaveLength(0);
        expect(allById(env, "person-item")).toHaveLength(3);
    });

    it("«Actualizar» repite el resumen y la lista", async () => {
        const env = await open("/contactos");
        button(env, "Actualizar").click();
        const seen = await serve(env);
        expect(seen.map((item) => item.path).sort()).toEqual(["/contactos", "/deudas-personales/resumen"]);
    });

    it("un cobro de cuota en vivo recarga el resumen en silencio y conserva lo mostrado", async () => {
        const env = await open("/contactos");
        env.realtime.emit(REAL_MESSAGES.installmentCharged);
        await new Promise((resolve) => setTimeout(resolve, 600));
        const seen = await serve(env, (request) =>
            request.request.url.endsWith("/resumen") ? { body: summary({ totalRemainingInCents: 1_000 }) } : undefined,
        );
        expect(seen.some((item) => item.path.endsWith("/resumen"))).toBe(true);
        expect(text(byId(env, "summary-total"))).toContain(formatMoney(1_000));
        expect(allById(env, "person-item")).toHaveLength(3);
    });

    it("quien escribe ve «Agregar contacto» en la pestaña de contactos y «Registrar deuda» en la de deudas", async () => {
        const env = await open("/contactos");
        expect(byId(env, "add-person")?.getAttribute("href")).toBe("/contactos(modal:contacto/nuevo)");
        expect(byId(env, "register-debt")).toBeNull();
        resetBody();
        const debts = await open("/contactos/deudas");
        expect(byId(debts, "register-debt")?.getAttribute("href")).toBe(
            "/contactos/deudas(modal:deuda-personal/nueva)",
        );
        expect(byId(debts, "add-person")).toBeNull();
    });

    it("el lector ve la nota de solo lectura y ningún botón de registrar", async () => {
        const env = await open("/contactos", { role: "READER" });
        expect(byId(env, "read-only-note")).not.toBeNull();
        expect(byId(env, "add-person")).toBeNull();
        expect(byId(env, "register-debt")).toBeNull();
        expect(allById(env, "register-debt-person")).toHaveLength(0);
    });

    it("las acciones llevan clases de movimiento y los enlaces miden al menos 44 px", async () => {
        const env = await open("/contactos");
        expect(allById(env, "person-item")[0]?.classList.contains("zx-item-in")).toBe(true);
        expect(links(env).length).toBeGreaterThan(0);
    });

    it("nada pide grupos ni miembros", async () => {
        const env = await open("/contactos");
        TestBed.tick();
        await settle(env.fixture);
        expect(env.urls.some((url) => /grupo|miembro/.test(url))).toBe(false);
    });
});

describe("lista de contactos: respuesta tardía", () => {
    it("la respuesta de una consulta vieja no pisa la nueva", async () => {
        const env = await setup({ url: "/contactos" });
        const first = env.http.match((r) => r.url.endsWith("/contactos"));
        expect(first).toHaveLength(1);
        env.http
            .match((r) => r.url.endsWith("/resumen"))
            .forEach((r) => {
                r.flush(summary());
            });
        await settle(env.fixture);
        button(env, "Archivados").click();
        await settle(env.fixture);
        const second = env.http.match((r) => r.url.endsWith("/contactos"));
        expect(second).toHaveLength(1);
        second[0]?.flush(contactPage([archivedContact()]));
        await settle(env.fixture);
        first[0]?.flush(contactPage(contacts()));
        await settle(env.fixture);
        expect(allById(env, "person-item")).toHaveLength(1);
    });
});
