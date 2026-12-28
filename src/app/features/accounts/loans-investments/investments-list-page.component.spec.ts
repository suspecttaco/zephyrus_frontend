import { TestBed } from "@angular/core/testing";
import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { ModalOutcome } from "@app/shared";
import { query } from "@app/testing/dom";
import { investment, INVESTMENT_ID, investmentPage } from "./loans-investments-fixtures";
import {
    answer,
    flushGroups,
    INVESTMENTS_URL,
    membersTable,
    resetBody,
    setup,
    text,
    type Replies,
    type SetupOptions,
    type Table,
} from "./loans-investments-testing";

afterEach(resetBody);

const table = (): Table => ({
    ...membersTable(),
    investments: { url: INVESTMENTS_URL, fallback: investmentPage([investment(), investment({ id: "b" })]) },
});

async function open(replies: Replies = {}, options: SetupOptions = {}) {
    const env = await setup({ ...options, url: "/inversiones" });
    await flushGroups(env);
    await answer(env, table(), replies);
    return env;
}

describe("InvestmentsListPageComponent", () => {
    it("R1: cabecera del mockup: regreso, hogar, acciones y pestañas", async () => {
        const env = await open({}, { me: ANA_ID });
        const href = (selector: string) => query(env.el, selector).getAttribute("href");
        expect(href("[data-testid=back-to-group]")).toBe(`/grupo/${GROUP_ID}`);
        expect(text(query(env.el, "[data-testid=back-to-group]"))).toBe("Volver al grupo");
        expect(text(query(env.el, "[data-testid=investments-kicker]"))).toBe("Hogar · Familia Gómez");
        expect(href("[data-testid=register]")).toBe("/inversiones(modal:inversion/nueva)");
        expect(href("[data-testid=section-tab-loans]")).toBe("/prestamos");
        expect(query(env.el, "[data-testid=section-tab-investments]").getAttribute("aria-selected")).toBe("true");
        expect(query(env.el, "[role=tablist]").getAttribute("aria-label")).toBe("Vistas de préstamos e inversiones");
        expect(text(query(env.el, "[data-testid=total]"))).toBe("2 inversiones");
    });

    it("R1: la fila muestra pastilla, total, tasa y rendimiento con su sentido", async () => {
        const env = await open();
        const row = query(env.el, "[data-testid=investment-link]");
        expect(row.getAttribute("href")).toBe(`/inversiones/${INVESTMENT_ID}`);
        expect(text(query(row, "[data-testid=status-badge]"))).toContain("Activa");
        expect(text(query(row, "[data-testid=investment-invested]"))).toBe("$1,000.00");
        expect(text(query(row, "[data-testid=investment-rate]"))).toBe("Rendimiento esperado 10.5 % anual");
        expect(text(query(row, "[data-testid=return-amount]"))).toBe("+$1,420.00");
        expect(text(query(row, "[data-testid=return-label]"))).toBe("Ganancia");
    });

    it("R1: quien no administra no ve el alta y lee por qué", async () => {
        const env = await open({}, { me: LUIS_ID });
        expect(env.el.querySelector("[data-testid=register]")).toBeNull();
        expect(env.el.querySelector("[data-testid=only-admin]")).not.toBeNull();
    });

    it("R1: el vacío ofrece el alta a la administración y el error ofrece reintento", async () => {
        const env = await open({ investments: { body: investmentPage([]) } });
        expect(query(env.el, "[data-testid=empty-register]").getAttribute("href")).toBe(
            "/inversiones(modal:inversion/nueva)",
        );
        resetBody();
        const failed = await open({ investments: { fail: 500 } });
        expect(text(failed.el)).toContain("Reintentar");
    });

    it("R3: una inversión registrada desde el modal recarga la lista sin esqueleto", async () => {
        const env = await open();
        TestBed.inject(ModalOutcome).emit({ type: "investment-saved", id: "x" });
        TestBed.tick();
        expect(env.http.match((r) => r.url === INVESTMENTS_URL)).toHaveLength(1);
        expect(env.el.querySelector("zx-skeleton")).toBeNull();
    });
});

describe("InvestmentsListPageComponent: administrador del sistema", () => {
    it.each([
        ["miembro", LUIS_ID],
        ["lector", REA_ID],
    ] as const)("que es %s del hogar no puede registrar", async (_, me) => {
        const env = await open({}, { role: "SYSTEM_ADMIN", me });
        expect(env.el.querySelector("[data-testid=register]")).toBeNull();
        expect(env.el.querySelector("[data-testid=only-admin]")).not.toBeNull();
    });

    it.each([
        ["pendiente", "hold"],
        ["fallido", { fail: 500 }],
    ] as const)("con el roster %s no se le ofrece registrar ni se afirma su rol", async (_, members) => {
        const env = await open({ members }, { role: "SYSTEM_ADMIN" });
        expect(env.el.querySelector("[data-testid=register]")).toBeNull();
        expect(env.el.querySelector("[data-testid=only-admin]")).toBeNull();
    });
});
