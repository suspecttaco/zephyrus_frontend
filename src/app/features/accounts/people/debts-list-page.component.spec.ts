import { query } from "@app/testing/dom";
import { formatMoney } from "@app/shared";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import {
    creditorCancelled,
    debt,
    debtPage,
    DEBIT_ID,
    DEBT_ACTIVE,
    oneOfEachDebt,
    partialDebt,
    SOFIA_ID,
    settledDebt,
} from "./people-fixtures";
import {
    allById,
    button,
    byId,
    choose,
    open,
    resetBody,
    serve,
    setup,
    settle,
    text,
    type Logged,
} from "./people-testing";

afterEach(resetBody);

const debtCalls = (seen: Logged[]) => seen.filter((item) => item.path === "/deudas-personales");

describe("lista de deudas por cobrar", () => {
    it("por omisión pide ACTIVE por fecha de alta descendente, 20 por página, sin contactId", async () => {
        const env = await open("/contactos/deudas");
        const [call] = debtCalls(env.seen);
        expect(debtCalls(env.seen)).toHaveLength(1);
        expect(call.params).toEqual({ estado: "ACTIVE", sortBy: "createdAt", order: "desc", limit: "20", page: "1" });
        expect(text(env.el.querySelector("h1"))).toBe("Deudas por cobrar");
        expect(env.seen.some((item) => item.path === "/contactos")).toBe(true);
    });

    it("«Todas» no manda estado y «Cobradas» manda SETTLED", async () => {
        const all = await open("/contactos/deudas?estado=todas");
        expect(debtCalls(all.seen)[0]?.params["estado"]).toBeUndefined();
        resetBody();
        const settled = await open("/contactos/deudas?estado=cobradas");
        expect(debtCalls(settled.seen)[0]?.params["estado"]).toBe("SETTLED");
    });

    it("una persona en la URL filtra con contactId y el selector la marca", async () => {
        const env = await open(`/contactos/deudas?persona=${SOFIA_ID}`);
        expect(debtCalls(env.seen)[0]?.params["contactId"]).toBe(SOFIA_ID);
        const select = env.el.querySelector<HTMLSelectElement>("select");
        expect(select?.value).toBe(SOFIA_ID);
    });

    it("una persona inválida en la URL se ignora sin petición extra", async () => {
        const env = await open("/contactos/deudas?persona=abc");
        expect(debtCalls(env.seen)[0]?.params["contactId"]).toBeUndefined();
        expect(env.seen.filter((item) => item.path.startsWith("/contactos/"))).toHaveLength(0);
    });

    it("elegir una persona actualiza la URL y repite solo la lista", async () => {
        const env = await open("/contactos/deudas");
        choose(env, "Contacto", SOFIA_ID);
        const seen = await serve(env);
        expect(env.router.url).toContain(`persona=${SOFIA_ID}`);
        expect(debtCalls(seen)[0]?.params["contactId"]).toBe(SOFIA_ID);
    });

    it("una cuenta en la URL filtra con cuentaId y ACTIVE, y el chip lleva su nombre", async () => {
        const env = await open(`/contactos/deudas?cuenta=${DEBIT_ID}`);
        const [call] = debtCalls(env.seen);
        expect(call.params["cuentaId"]).toBe(DEBIT_ID);
        expect(call.params["estado"]).toBe("ACTIVE");
        expect(text(byId(env, "account-filter"))).toBe("Cuenta: Nómina BBVA Quitar filtro");
    });

    it("una cuenta inválida se ignora: sin cuentaId, sin chip y sin pedir cuentas", async () => {
        const env = await open("/contactos/deudas?cuenta=abc");
        expect(debtCalls(env.seen)[0]?.params["cuentaId"]).toBeUndefined();
        expect(byId(env, "account-filter")).toBeNull();
        expect(env.seen.some((item) => item.path === "/cuentas")).toBe(false);
    });

    it("si las cuentas no cargan el chip dice «Cuenta filtrada» y la lista no se bloquea", async () => {
        const env = await open(`/contactos/deudas?cuenta=${DEBIT_ID}`, {}, (request) =>
            request.request.url.endsWith("/cuentas") ? { fail: 500 } : undefined,
        );
        expect(text(byId(env, "account-filter"))).toBe("Cuenta filtrada Quitar filtro");
        expect(allById(env, "debt-item").length).toBeGreaterThan(0);
    });

    it("una cuenta sin deudas activas muestra su vacío y el chip entra con la animación de paneles", async () => {
        const env = await open(`/contactos/deudas?cuenta=${DEBIT_ID}`, {}, (request) =>
            request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined,
        );
        expect(text(env.el)).toContain("No hay deudas activas ligadas a esta cuenta");
        expect(byId(env, "account-filter")?.closest(".zx-pane")?.classList.contains("zx-pane-in-forward")).toBe(true);
    });

    it("quitar el filtro conserva estado y persona, vuelve a la página 1 y repite la lista", async () => {
        const env = await open(`/contactos/deudas?cuenta=${DEBIT_ID}&persona=${SOFIA_ID}&estado=todas&pagina=2`);
        byId(env, "remove-account-filter")?.click();
        const seen = await serve(env);
        expect(env.router.url).toContain(`persona=${SOFIA_ID}`);
        expect(env.router.url).toContain("estado=todas");
        expect(env.router.url).not.toContain("cuenta=");
        expect(env.router.url).not.toContain("pagina=");
        expect(debtCalls(seen)[0]?.params["cuentaId"]).toBeUndefined();
    });

    it("cada fila muestra el estado, el origen y el monto según su estado", async () => {
        const env = await open("/contactos/deudas?estado=todas");
        const rows = allById(env, "debt-item");
        expect(rows).toHaveLength(oneOfEachDebt().length);
        const active = rows[0];
        expect(text(active.querySelector('[data-testid="debt-pending"]'))).toContain(formatMoney(50_000));
        expect(text(active.querySelector('[data-testid="debt-origin"]'))).toBe("Gasto en Nómina BBVA");
        expect(active.querySelector('[data-testid="debt-link"]')?.getAttribute("href")).toBe(
            `/contactos/deudas/${DEBT_ACTIVE}`,
        );
        const partial = rows[1];
        expect(partial.querySelector('[data-testid="debt-progress"]')).not.toBeNull();
        expect(text(partial.querySelector('[data-testid="debt-collected"]'))).toBe(
            `Cobrado ${formatMoney(11_000)} de ${formatMoney(50_000)}`,
        );
        expect(active.querySelector('[data-testid="debt-progress"]')).toBeNull();
        expect(active.querySelector('[data-testid="debt-collected"]')).toBeNull();
        const settledRow = rows[2];
        expect(text(settledRow)).toContain("Cobrada");
        const cancelled = rows[3];
        expect(text(cancelled.querySelector('[data-testid="debt-cancelled-label"]'))).toBe("Anulada");
        const purchase = rows[4];
        expect(text(purchase)).toContain("Anulada por cancelación de la compra");
        const installments = rows[5];
        expect(text(installments.querySelector('[data-testid="debt-due-now"]'))).toContain(formatMoney(20_000));
        expect(text(rows[6].querySelector('[data-testid="debt-origin"]'))).toBe("Préstamo en efectivo");
    });

    it("sin deudas y sin filtros invita a registrar; con filtros ofrece quitarlos", async () => {
        const empty = (request: { request: { url: string } }) =>
            request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined;
        const env = await open("/contactos/deudas", {}, empty);
        expect(text(env.el)).toContain("Todavía no tienes deudas por cobrar");
        expect(byId(env, "empty-register-debt")?.getAttribute("href")).toBe(
            "/contactos/deudas(modal:deuda-personal/nueva)",
        );
        resetBody();
        const filtered = await open("/contactos/deudas?estado=cobradas", {}, empty);
        expect(text(byId(filtered, "debts-empty"))).toBe("No hay deudas registradas con este filtro.");
        expect(byId(filtered, "empty-register-debt")).toBeNull();
    });

    it("el lector no ve el botón de registrar en el vacío", async () => {
        const env = await open("/contactos/deudas", { role: "READER" }, (request) =>
            request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined,
        );
        expect(byId(env, "empty-register-debt")).toBeNull();
        expect(byId(env, "register-debt")).toBeNull();
    });

    it("un 404 de la persona quita el filtro y deja el aviso", async () => {
        const ghost = "a1000000-0000-4000-8000-0000000000ff";
        let failed = false;
        const env = await open(`/contactos/deudas?persona=${ghost}`, {}, (request) => {
            if (
                request.request.url.endsWith("/deudas-personales") &&
                request.request.params.get("contactId") === ghost
            ) {
                failed = true;
                return { fail: 404, code: "not_found" };
            }
            return undefined;
        });
        await serve(env);
        expect(failed).toBe(true);
        expect(text(byId(env, "person-gone"))).toBe("Ese contacto ya no existe");
        expect(env.router.url).not.toContain("persona=");
    });

    it("un error se reintenta sin tocar otra cosa; la respuesta tardía de otra consulta no pisa la nueva", async () => {
        const failing = await open("/contactos/deudas", {}, (request) =>
            request.request.url.endsWith("/deudas-personales") ? { fail: 500 } : undefined,
        );
        expect(text(failing.el)).toContain("No pudimos cargar las deudas.");
        resetBody();
        const env = await setup({ url: "/contactos/deudas" });
        await settle(env.fixture);
        const first = env.http.match((r) => r.url.endsWith("/deudas-personales"));
        env.http
            .match((r) => r.url.endsWith("/resumen"))
            .forEach((r) => {
                r.flush({ totalRemainingInCents: 0, dueNowInCents: 0, count: 0, byContact: [] });
            });
        env.http
            .match((r) => r.url.endsWith("/contactos"))
            .forEach((r) => {
                r.flush({ data: [], page: 1, limit: 100, total: 0, totalPages: 0 });
            });
        await settle(env.fixture);
        button(env, "Cobradas").click();
        await settle(env.fixture);
        const second = env.http.match((r) => r.url.endsWith("/deudas-personales"));
        second[0]?.flush(debtPage([settledDebt()]));
        await settle(env.fixture);
        first[0]?.flush(debtPage(oneOfEachDebt()));
        await settle(env.fixture);
        expect(allById(env, "debt-item")).toHaveLength(1);
    });

    it("la paginación acota la página y la tabla de estados no depende del orden", async () => {
        const env = await open("/contactos/deudas?pagina=9", {}, (request) =>
            request.request.url.endsWith("/deudas-personales")
                ? { body: debtPage(oneOfEachDebt(), { page: 9, totalPages: 3 }) }
                : undefined,
        );
        await settle(env.fixture);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(env.router.url).toContain("pagina=3");
    });

    it("un cobro de cuota en vivo recarga la lista en silencio con la misma consulta", async () => {
        const env = await open("/contactos/deudas?estado=todas");
        env.realtime.emit(REAL_MESSAGES.installmentCharged);
        await new Promise((resolve) => setTimeout(resolve, 600));
        const seen = await serve(env);
        expect(debtCalls(seen)).toHaveLength(1);
        expect(debtCalls(seen)[0]?.params["estado"]).toBeUndefined();
        expect(allById(env, "debt-item")).toHaveLength(oneOfEachDebt().length);
    });

    it("las filas llevan zx-item-in y ningún grupo ni miembro se consulta", async () => {
        const env = await open("/contactos/deudas");
        expect(allById(env, "debt-item")[0]?.classList.contains("zx-item-in")).toBe(true);
        expect(env.urls.some((url) => /grupo|miembro/.test(url))).toBe(false);
    });

    it("el marco calca la apertura de contactos: kicker, título, ayuda, acciones y la barra «Vistas de contactos»", async () => {
        const env = await open("/contactos/deudas");
        expect(text(byId(env, "people-kicker"))).toBe("Agenda personal");
        expect(text(env.el.querySelector("h1"))).toBe("Deudas por cobrar");
        expect(text(byId(env, "help"))).toBe("Lo que te deben los contactos registrados, con sus cobros.");
        expect(text(byId(env, "refresh"))).toContain("Actualizar");
        expect(byId(env, "register-debt")?.getAttribute("href")).toBe("/contactos/deudas(modal:deuda-personal/nueva)");
        expect(byId(env, "add-person")).toBeNull();
        const list = env.el.querySelector("[role='tablist']");
        expect(list?.getAttribute("aria-label")).toBe("Vistas de contactos");
        expect(list?.className).toContain("border-b");
        expect([...(list?.querySelectorAll("[role='tab']") ?? [])].map(text)).toEqual([
            "Contactos",
            "Deudas por cobrar",
        ]);
        expect(env.el.querySelector("[aria-label='Resumen de cobros']")).not.toBeNull();
        expect(text(env.el.querySelector("section[aria-label='Lista de deudas'] h2"))).toBe("Lista de deudas");
    });

    it("las flechas mueven el foco entre los chips de estado sin elegir", async () => {
        const env = await open("/contactos/deudas");
        document.body.append(env.el);
        const chip = (value: string) => query(env.el, `[data-testid="state-${value}"]`);
        chip("activas").focus();
        chip("activas").dispatchEvent(
            new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
        );
        expect(document.activeElement).toBe(chip("cobradas"));
        chip("cobradas").dispatchEvent(
            new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
        );
        expect(document.activeElement).toBe(chip("activas"));
        expect(env.router.url).not.toContain("estado=cobradas");
        expect(chip("activas").getAttribute("aria-pressed")).toBe("true");
        env.el.remove();
    });
});

describe("filas: vencimiento (F68 R19)", () => {
    it("las abiertas con fecha la muestran y marcan las vencidas; las cerradas y sin fecha no", async () => {
        const env = await open("/contactos/deudas", {}, undefined, {
            debts: [
                debt({ dueDate: "2026-12-20" }),
                partialDebt({ dueDate: "2026-12-01" }),
                settledDebt({ dueDate: "2026-12-01" }),
                creditorCancelled(),
            ],
        });
        const rows = allById(env, "debt-link").map((row) => ({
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
