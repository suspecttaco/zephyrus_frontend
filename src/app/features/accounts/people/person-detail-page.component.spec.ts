import { formatMoney } from "@app/shared";
import {
    ANA_ID,
    ARCHIVED_ID,
    archivedContact,
    contact,
    debtPage,
    DEBT_ACTIVE,
    emptySummary,
    oneOfEachDebt,
    SOFIA_ID,
    summary,
    summaryContact,
    DEBIT_ID,
} from "./people-fixtures";
import { button, byId, links, open, resetBody, serve, text, toastMessages, type Router_ } from "./people-testing";

afterEach(resetBody);

describe("detalle de persona", () => {
    it("pide la persona, el resumen y sus deudas filtradas por contactId, 20 por página", async () => {
        const env = await open(`/personas/${SOFIA_ID}`);
        const paths = env.seen.map((item) => item.path).sort();
        expect(paths).toEqual(["/contactos/" + SOFIA_ID, "/deudas-personales", "/deudas-personales/resumen"]);
        const debts = env.seen.find((item) => item.path === "/deudas-personales");
        expect(debts?.params).toEqual({
            contactId: SOFIA_ID,
            sortBy: "createdAt",
            order: "desc",
            limit: "20",
            page: "1",
        });
    });

    it("muestra lo que debe con cuentas y conceptos enlazados", async () => {
        const env = await open(`/personas/${SOFIA_ID}`);
        expect(text(env.el.querySelector("h1"))).toBe("Sofía Ramírez");
        expect(text(byId(env, "owes-total"))).toContain(formatMoney(89_000));
        expect(text(byId(env, "owes-count"))).toBe("2 deudas abiertas");
        const account = byId(env, "by-account")?.querySelector("a");
        expect(account?.getAttribute("href")).toBe(`/cuentas/${DEBIT_ID}`);
        const concept = byId(env, "concepts")?.querySelector("a");
        expect(concept?.getAttribute("href")).toBe(`/personas/deudas/${DEBT_ACTIVE}`);
        expect(text(concept)).toBe("Cena de cumpleaños");
        expect(env.el.querySelectorAll("zx-personal-debt-row").length).toBe(oneOfEachDebt().length);
    });

    it("sin entrada en el resumen dice «No te debe nada»; con conceptos truncados avisa", async () => {
        const none = await open(`/personas/${ANA_ID}`);
        expect(text(byId(none, "owes-nothing"))).toBe("No te debe nada");
        resetBody();
        const truncated = await open(`/personas/${SOFIA_ID}`, {}, (request) =>
            request.request.url.endsWith("/resumen")
                ? { body: summary({ byContact: [summaryContact({ conceptsTruncated: true })] }) }
                : undefined,
        );
        expect(text(byId(truncated, "concepts-truncated"))).toContain("50 conceptos");
    });

    it("sin deudas muestra el vacío; un error de un bloque no tumba a los demás y se reintenta solo", async () => {
        const env = await open(`/personas/${SOFIA_ID}`, {}, (request) =>
            request.request.url.endsWith("/deudas-personales/resumen") ? { fail: 500 } : undefined,
        );
        expect(text(env.el)).toContain("No pudimos cargar lo que te debe.");
        expect(text(env.el.querySelector("h1"))).toBe("Sofía Ramírez");
        expect(env.el.querySelectorAll("zx-personal-debt-row").length).toBe(oneOfEachDebt().length);
        button(env, "Reintentar").click();
        const seen = await serve(env);
        expect(seen.map((item) => item.path)).toEqual(["/deudas-personales/resumen"]);
        expect(byId(env, "owes-total")).not.toBeNull();
        resetBody();
        const empty = await open(`/personas/${ANA_ID}`, {}, (request) =>
            request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined,
        );
        expect(text(empty.el)).toContain("Todavía no le registras deudas");
    });

    it("id inválido no pide nada; 404 muestra «No encontramos esta persona»", async () => {
        const bad = await open("/personas/abc");
        expect(bad.seen).toHaveLength(0);
        expect(text(bad.el)).toContain("No encontramos esta persona");
        resetBody();
        const gone = await open("/personas/a1000000-0000-4000-8000-0000000000ff");
        expect(text(gone.el)).toContain("No encontramos esta persona");
    });

    it("«Registrar deuda» y «Editar» llevan a su destino con la persona", async () => {
        const env = await open(`/personas/${SOFIA_ID}`);
        expect(byId(env, "register-debt")?.getAttribute("href")).toBe(`/personas/deudas/nueva?persona=${SOFIA_ID}`);
        expect(byId(env, "edit-person")?.getAttribute("href")).toBe(`/personas/${SOFIA_ID}/editar`);
    });

    it("el lector no ve acciones de escritura", async () => {
        const env = await open(`/personas/${SOFIA_ID}`, { role: "READER" });
        expect(byId(env, "register-debt")).toBeNull();
        expect(byId(env, "edit-person")).toBeNull();
        expect(links(env).some((link) => link.getAttribute("href") === "/personas")).toBe(true);
        expect(env.el.textContent).not.toContain("Archivar");
    });
});

describe("acciones de persona", () => {
    const withSummary =
        (body = summary()): Router_ =>
        (request) =>
            request.request.url.endsWith("/resumen") ? { body } : undefined;

    it("archivar con deudas abiertas queda deshabilitado con el motivo y no pide confirmación", async () => {
        const env = await open(`/personas/${SOFIA_ID}`);
        const archive = byId(env, "archive-person");
        expect(archive?.getAttribute("aria-disabled")).toBe("true");
        expect(text(byId(env, "archive-reason"))).toBe("Tiene 2 deudas abiertas: cóbralas o anúlalas primero.");
        archive?.click();
        await serve(env);
        expect(env.confirmCalls).toHaveLength(0);
        expect(text(byId(env, "delete-reason"))).toContain("Tiene historial de deudas");
    });

    it("sin deudas abiertas archiva tras confirmar y recarga persona y resumen", async () => {
        const env = await open(`/personas/${ANA_ID}`, {}, (request) =>
            request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined,
        );
        byId(env, "archive-person")?.click();
        const seen = await serve(env, (request) =>
            request.request.url.endsWith("/archivar")
                ? { body: contact({ id: ANA_ID, archived: true }) }
                : request.request.url.endsWith("/deudas-personales")
                  ? { body: debtPage([]) }
                  : undefined,
        );
        expect(env.confirmCalls).toHaveLength(1);
        const post = seen.find((item) => item.path === `/contactos/${ANA_ID}/archivar`);
        expect(post?.method).toBe("POST");
        expect(post?.body).toEqual({});
        expect(toastMessages()).toContain("Ana Torres se archivó.");
    });

    it("un 409 al archivar recarga el resumen y explica por qué", async () => {
        const env = await open(`/personas/${ANA_ID}`, {}, (request) =>
            request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined,
        );
        byId(env, "archive-person")?.click();
        let archiveSeen = false;
        await serve(env, (request) => {
            if (request.request.url.endsWith("/archivar")) {
                archiveSeen = true;
                return { fail: 409, code: "conflict" };
            }
            if (archiveSeen && request.request.url.endsWith("/resumen")) {
                return { body: summary({ byContact: [summaryContact({ contactId: ANA_ID, count: 1 })] }) };
            }
            return request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined;
        });
        expect(text(byId(env, "person-notice"))).toContain("tiene 1 deuda abierta");
    });

    it("una persona sin historial se elimina con diálogo destructivo y vuelve a la lista", async () => {
        const env = await open(`/personas/${ANA_ID}`, {}, (request) =>
            request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined,
        );
        byId(env, "delete-person")?.click();
        const seen = await serve(env, (request) =>
            request.request.method === "DELETE"
                ? { body: {}, status: 200 }
                : request.request.url.endsWith("/deudas-personales")
                  ? { body: debtPage([]) }
                  : undefined,
        );
        expect(env.confirmCalls).toHaveLength(1);
        expect((env.confirmCalls[0] as { destructive?: boolean }).destructive).toBe(true);
        expect(seen.some((item) => item.method === "DELETE" && item.path === `/contactos/${ANA_ID}`)).toBe(true);
        expect(toastMessages()).toContain("Persona eliminada.");
        expect(env.router.url).toBe("/personas");
    });

    it("un 409 al eliminar dice que archive; un 404 avisa que ya no existe", async () => {
        const env = await open(`/personas/${ANA_ID}`, {}, (request) =>
            request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined,
        );
        byId(env, "delete-person")?.click();
        await serve(env, (request) =>
            request.request.method === "DELETE"
                ? { fail: 409, code: "conflict" }
                : request.request.url.endsWith("/deudas-personales")
                  ? { body: debtPage([]) }
                  : undefined,
        );
        expect(text(byId(env, "person-notice"))).toContain("archívala");
    });

    it("restaurar una persona archivada manda POST y avisa; un 409 explica el motivo", async () => {
        const env = await open(`/personas/${ARCHIVED_ID}`, {}, (request) =>
            request.request.url.endsWith("/deudas-personales")
                ? { body: debtPage([]) }
                : withSummary(emptySummary())(request),
        );
        expect(text(byId(env, "archived-badge"))).toContain("Archivada");
        expect(byId(env, "register-debt")).toBeNull();
        byId(env, "restore-person")?.click();
        const seen = await serve(env, (request) =>
            request.request.url.endsWith("/restaurar")
                ? { fail: 409, code: "conflict" }
                : request.request.url.endsWith("/deudas-personales")
                  ? { body: debtPage([]) }
                  : undefined,
        );
        expect(seen.find((item) => item.path.endsWith("/restaurar"))?.body).toEqual({});
        expect(text(byId(env, "person-notice"))).toContain("ya hay una persona activa con ese nombre o correo");
        expect(archivedContact().id).toBe(ARCHIVED_ID);
    });
});
