import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { ANA_ID, group, GROUP_ID, OTHER_GROUP_ID } from "@app/core/groups/group-fixtures";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import { ModalOutcome } from "@app/shared";
import { query } from "@app/testing/dom";
import { loan, loanPage, paidLoan } from "./loans-investments-fixtures";
import {
    answer,
    buttons,
    byText,
    flushGroups,
    links,
    LOANS_URL,
    membersTable,
    params,
    resetBody,
    settle,
    setup,
    text,
    type Env,
    type Replies,
    type Table,
} from "./loans-investments-testing";

afterEach(resetBody);

const listTable = (pages = loanPage([loan(), paidLoan()])): Table => ({
    ...membersTable(),
    loans: { url: LOANS_URL, fallback: pages },
});

async function open(replies: Replies = {}, url = "/prestamos", options: Parameters<typeof setup>[0] = {}) {
    const env = await setup({ ...options, url });
    await flushGroups(env);
    const seen = await answer(env, listTable(), replies);
    return { env, seen };
}

describe("LoansListPageComponent", () => {
    it("R1: muestra el marco y pide solo activos del hogar con order desc y límite 20", async () => {
        const { env, seen } = await open();
        expect(text(query(env.el, "h1"))).toBe("Préstamos");
        expect(seen["loans"]).toHaveLength(1);
        expect(params(seen["loans"][0])).toMatchObject({
            grupo: GROUP_ID,
            estado: "ACTIVE",
            order: "desc",
            limit: "20",
            page: "1",
        });
    });

    it("R2: cada fila enlaza al detalle y muestra monto inicial y saldo", async () => {
        const { env } = await open({}, "/prestamos?estado=todos");
        const rows = links(env).filter((a) => a.getAttribute("href")?.startsWith("/prestamos/"));
        expect(rows.map((a) => a.getAttribute("href"))).toContain("/prestamos/11111111-1111-4111-8111-111111111111");
        expect(text(query(env.el, "[data-testid=loan-initial]"))).toContain("$3,000.00");
        expect(text(query(env.el, "[data-testid=loan-remaining]"))).toContain("$2,000.00");
        expect(text(query(env.el, "[data-testid=total]"))).toBe("2 préstamos");
    });

    it("R1: el filtro «Pagados» manda estado=PAID y lo escribe en la URL", async () => {
        const { env } = await open({}, "/prestamos?estado=pagados&participacion=preste");
        const requests = env.requests.filter((r) => r.url.startsWith(LOANS_URL));
        expect(requests.at(-1)?.url).toContain("estado=PAID");
        expect(requests.at(-1)?.url).toContain(`lenderId=${ANA_ID}`);
    });

    it("R1: los parámetros inválidos se limpian de la URL", async () => {
        const { env } = await open({}, "/prestamos?estado=zzz&pagina=-3");
        expect(env.router.url).toBe("/prestamos");
    });

    it("R1: sin préstamos ofrece el alta a quien puede registrar", async () => {
        const { env } = await open({ loans: { body: loanPage([]) } });
        expect(text(env.el)).toContain("Todavía no hay préstamos");
        expect(links(env).some((a) => a.getAttribute("href") === "/prestamos(modal:prestamo/nuevo)")).toBe(true);
    });

    it("R13: el lector no ve el botón de registrar y recibe la nota de solo lectura", async () => {
        const { env } = await open({}, "/prestamos", { role: "READER" });
        expect(env.el.querySelector("[data-testid=register]")).toBeNull();
        expect(env.el.querySelector("[data-testid=read-only-note]")).not.toBeNull();
    });

    it("R1: un error del listado muestra reintento y el reintento vuelve a pedir", async () => {
        const { env } = await open({ loans: { fail: 500 } });
        const retry = byText(buttons(env), "Reintentar");
        retry.click();
        await settle(env.fixture);
        const again = env.http.match((r) => r.url === LOANS_URL);
        expect(again).toHaveLength(1);
        again[0].flush(loanPage([loan()]));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid=total]"))).toBe("1 préstamo");
    });

    it("R1: cabecera del mockup: regreso, hogar, pestañas, filtros y pie", async () => {
        const { env } = await open();
        const href = (selector: string) => query(env.el, selector).getAttribute("href");
        expect(href("[data-testid=back-to-group]")).toBe(`/grupo/${GROUP_ID}`);
        expect(text(query(env.el, "[data-testid=back-to-group]"))).toBe("Volver al grupo");
        expect(text(query(env.el, "[data-testid=loans-kicker]"))).toBe("Hogar · Familia Gómez");
        expect(href("[data-testid=register]")).toBe("/prestamos(modal:prestamo/nuevo)");
        expect(href("[data-testid=section-tab-investments]")).toBe("/inversiones");
        expect(query(env.el, "[data-testid=section-tab-loans]").getAttribute("aria-selected")).toBe("true");
        expect(query(env.el, "[role=tablist]").getAttribute("aria-label")).toBe("Vistas de préstamos");
        const pressed = [...env.el.querySelectorAll("[aria-pressed=true]")].map((chip) => text(chip));
        expect(pressed).toEqual(["Activos", "Todos"]);
        expect(text(query(env.el, "[data-testid=balances-note]"))).toBe(
            "Cada préstamo y cada abono se reflejan en el balance entre ustedes. Ver balances",
        );
        expect(text(query(env.el, "[data-testid=loan-paid]"))).toBe("Pagado $1,000.00 de $3,000.00");
    });

    it("R1: un préstamo registrado desde el modal recarga la lista sin esqueleto", async () => {
        const { env } = await open();
        TestBed.inject(ModalOutcome).emit({ type: "loan-saved", id: "x" });
        TestBed.tick();
        expect(env.http.match((r) => r.url === LOANS_URL)).toHaveLength(1);
        expect(env.el.querySelector("zx-skeleton")).toBeNull();
    });

    it("R1: sin hogar no pide préstamos", async () => {
        const env: Env = await setup();
        await flushGroups(env, []);
        expect(env.http.match((r) => r.url === LOANS_URL)).toHaveLength(0);
    });
});

describe("Tiempo real y ?hogar (R1, R14)", () => {
    it("un cambio de balance recarga la lista de préstamos una sola vez y sin parpadeo", async () => {
        const { env } = await open();
        vi.useFakeTimers();
        try {
            env.realtime.emit(REAL_MESSAGES.balanceChanged);
            env.realtime.emit(REAL_MESSAGES.balanceChanged);
            vi.advanceTimersByTime(500);
            expect(env.http.match((r) => r.url === LOANS_URL)).toHaveLength(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it("?hogar= con un hogar propio lo activa y se quita de la URL", async () => {
        const env = await setup({ url: `/prestamos?hogar=${OTHER_GROUP_ID}` });
        await flushGroups(env, [group(), group({ id: OTHER_GROUP_ID, name: "Casa B" })]);
        await settle(env.fixture);
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(OTHER_GROUP_ID);
        expect(env.router.url).toBe("/prestamos");
    });

    it("?hogar= ajeno se descarta sin cambiar el hogar activo", async () => {
        const env = await setup({ url: "/prestamos?hogar=dddddddd-dddd-4ddd-8ddd-dddddddd0999" });
        await flushGroups(env);
        await settle(env.fixture);
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(GROUP_ID);
        expect(env.router.url).toBe("/prestamos");
    });
});
