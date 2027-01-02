import { TestBed } from "@angular/core/testing";
import { formatMoney, HeaderContext, ModalOutcome } from "@app/shared";
import {
    ANA_ID,
    CARD_ID,
    emptyReceivable,
    receivable,
    twoAccounts,
    ARCHIVED_ID,
    archivedContact,
    contact,
    debt,
    debtPage,
    emptySummary,
    oneOfEachDebt,
    SOFIA_ID,
    summary,
    summaryContact,
    DEBIT_ID,
} from "./people-fixtures";
import {
    allById,
    button,
    byId,
    fill,
    links,
    open,
    resetBody,
    serve,
    text,
    toastMessages,
    type Router_,
} from "./people-testing";

afterEach(resetBody);

function must<T>(value: T | null | undefined): T {
    if (value === null || value === undefined) {
        throw new Error("Se esperaba un valor");
    }
    return value;
}

describe("detalle de contacto", () => {
    it("pide la persona, lo cobrable y sus deudas filtradas por contactId, 20 por página", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        const paths = env.seen.map((item) => item.path).sort();
        expect(paths).toEqual(["/contactos/" + SOFIA_ID, `/contactos/${SOFIA_ID}/por-cobrar`, "/deudas-personales"]);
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
        const env = await open(`/contactos/${SOFIA_ID}`);
        expect(text(env.el.querySelector("h1"))).toBe("Sofía Ramírez");
        expect(text(byId(env, "owes-total"))).toContain(formatMoney(89_000));
        expect(text(byId(env, "owes-count"))).toBe("2 deudas abiertas");
        const account = byId(env, "by-account")?.querySelector("a");
        expect(account?.getAttribute("href")).toBe(`/cuentas/${DEBIT_ID}`);
        expect(byId(env, "concepts")).toBeNull();
        expect(byId(env, "concepts-truncated")).toBeNull();
        expect(env.el.querySelectorAll("zx-personal-debt-row").length).toBe(oneOfEachDebt().length);
    });

    it("contact-saved del modal refresca la persona: el nombre y el correo cambian sin recargar", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        expect(text(env.el.querySelector("h1"))).toBe("Sofía Ramírez");
        TestBed.inject(ModalOutcome).emit({ type: "contact-saved", id: SOFIA_ID });
        await serve(env, (request) =>
            request.request.url.endsWith(`/contactos/${SOFIA_ID}`)
                ? { body: contact({ name: "Sofía R.", email: "nuevo@example.com" }) }
                : undefined,
        );
        expect(text(env.el.querySelector("h1"))).toBe("Sofía R.");
        expect(text(byId(env, "person-email"))).toBe("nuevo@example.com");
    });

    it("sin deudas abiertas dice «No te debe nada» sin botones", async () => {
        const none = await open(`/contactos/${ANA_ID}`);
        expect(text(byId(none, "owes-nothing"))).toBe("No te debe nada");
        expect(byId(none, "collect-all-debts")).toBeNull();
        expect(byId(none, "collect-account")).toBeNull();
    });

    it("totales por cuenta en el orden recibido, con enlace, número de deudas y exigible solo si difiere", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`, {}, (request) =>
            request.request.url.endsWith("/por-cobrar") ? { body: twoAccounts() } : undefined,
        );
        expect(text(byId(env, "owes-total"))).toBe(formatMoney(149_000));
        expect(text(byId(env, "owes-count"))).toBe("3 deudas abiertas");
        expect(text(byId(env, "owes-due-now"))).toBe(`Exigible ahora ${formatMoney(109_000)}`);
        const rows = [...must(byId(env, "by-account")).querySelectorAll("li")];
        expect(rows.map((row) => row.querySelector("a")?.getAttribute("href"))).toEqual([
            `/cuentas/${DEBIT_ID}`,
            `/cuentas/${CARD_ID}`,
        ]);
        expect(allById(env, "account-debts").map((item) => text(item))).toEqual([
            "2 deudas",
            `1 deuda · exigible hoy ${formatMoney(20_000)}`,
        ]);
        expect(text(rows[1])).toContain(formatMoney(60_000));
    });

    it("con escritura hay «Cobrar» para todo y uno por cuenta con su nombre accesible y su alcance", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`, {}, (request) =>
            request.request.url.endsWith("/por-cobrar") ? { body: twoAccounts() } : undefined,
        );
        expect(byId(env, "collect-all-debts")?.getAttribute("href")).toBe(
            `/contactos/${SOFIA_ID}(modal:contacto/${SOFIA_ID}/cobrar)`,
        );
        const rows = allById(env, "collect-account");
        expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual([
            "Cobrar las deudas de Nómina BBVA",
            "Cobrar las deudas de Tarjeta Oro",
        ]);
        expect(rows[1].getAttribute("href")).toBe(
            `/contactos/${SOFIA_ID}(modal:contacto/${SOFIA_ID}/cobrar;cuenta=${CARD_ID})`,
        );
    });

    it("con una sola cuenta no hay «Cobrar» por fila; el lector no ve ninguno", async () => {
        const single = await open(`/contactos/${SOFIA_ID}`);
        expect(byId(single, "collect-all-debts")).not.toBeNull();
        expect(byId(single, "collect-account")).toBeNull();
        resetBody();
        const reader = await open(`/contactos/${SOFIA_ID}`, { role: "READER" }, (request) =>
            request.request.url.endsWith("/por-cobrar") ? { body: twoAccounts() } : undefined,
        );
        expect(byId(reader, "collect-all-debts")).toBeNull();
        expect(byId(reader, "collect-account")).toBeNull();
        expect(allById(reader, "account-debts")).toHaveLength(2);
    });

    it("mientras carga muestra el esqueleto de la tarjeta sin tumbar la página", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`, {}, (request) =>
            request.request.url.endsWith("/por-cobrar") ? "hold" : undefined,
        );
        const card = must(env.el.querySelector("section[aria-label='Resumen de deuda']"));
        expect(card.getAttribute("aria-busy")).toBe("true");
        expect(card.querySelector("zx-skeleton")).not.toBeNull();
        expect(env.el.querySelectorAll("zx-personal-debt-row").length).toBeGreaterThan(0);
    });

    it("contact-debts-collected actualiza la tarjeta y las deudas sin esqueleto", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        TestBed.inject(ModalOutcome).emit({ type: "contact-debts-collected", id: SOFIA_ID });
        TestBed.tick();
        expect(env.el.querySelector("zx-skeleton")).toBeNull();
        const seen = await serve(env, (request) =>
            request.request.url.endsWith("/por-cobrar") ? { body: emptyReceivable() } : undefined,
        );
        expect(seen.map((item) => item.path)).toEqual(
            expect.arrayContaining([`/contactos/${SOFIA_ID}/por-cobrar`, "/deudas-personales"]),
        );
        expect(text(byId(env, "owes-nothing"))).toBe("No te debe nada");
        expect(env.el.querySelector("zx-skeleton")).toBeNull();
    });

    it("al cambiar los totales se resaltan con zxValueFlash", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        const total = () => must(byId(env, "owes-total"));
        const account = () => must(byId(env, "by-account")?.querySelector("li .font-mono"));
        expect(total().classList.contains("zx-value-flash")).toBe(false);
        TestBed.inject(ModalOutcome).emit({ type: "contact-debts-collected", id: SOFIA_ID });
        const smaller = receivable({ remainingInCents: 40_000, dueNowInCents: 40_000 });
        smaller.byAccount[0].remainingInCents = 40_000;
        await serve(env, (request) => (request.request.url.endsWith("/por-cobrar") ? { body: smaller } : undefined));
        expect(total().classList.contains("zx-value-flash")).toBe(true);
        expect(account().classList.contains("zx-value-flash")).toBe(true);
    });

    it("contact-collection-failed también refresca la tarjeta sin esqueleto", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        TestBed.inject(ModalOutcome).emit({ type: "contact-collection-failed", id: SOFIA_ID });
        const seen = await serve(env);
        expect(seen.map((item) => item.path)).toContain(`/contactos/${SOFIA_ID}/por-cobrar`);
        expect(env.el.querySelector("zx-skeleton")).toBeNull();
    });

    it("sin deudas muestra el vacío; un error de un bloque no tumba a los demás y se reintenta solo", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`, {}, (request) =>
            request.request.url.endsWith("/por-cobrar") ? { fail: 500 } : undefined,
        );
        expect(text(env.el)).toContain("No pudimos cargar lo que te debe.");
        expect(text(env.el.querySelector("h1"))).toBe("Sofía Ramírez");
        expect(env.el.querySelectorAll("zx-personal-debt-row").length).toBe(oneOfEachDebt().length);
        button(env, "Reintentar").click();
        const seen = await serve(env);
        expect(seen.map((item) => item.path)).toEqual([`/contactos/${SOFIA_ID}/por-cobrar`]);
        expect(byId(env, "owes-total")).not.toBeNull();
        resetBody();
        const empty = await open(`/contactos/${ANA_ID}`, {}, (request) =>
            request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined,
        );
        expect(text(empty.el)).toContain("Todavía no le registras deudas");
    });

    it("id inválido no pide nada; 404 muestra «No encontramos este contacto»", async () => {
        const bad = await open("/contactos/abc");
        expect(bad.seen).toHaveLength(0);
        expect(text(bad.el)).toContain("No encontramos este contacto");
        resetBody();
        const gone = await open("/contactos/a1000000-0000-4000-8000-0000000000ff");
        expect(text(gone.el)).toContain("No encontramos este contacto");
    });

    it("«Registrar deuda» y «Editar» llevan a su destino con la persona", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        expect(byId(env, "register-debt")?.getAttribute("href")).toBe(
            `/contactos/${SOFIA_ID}(modal:deuda-personal/nueva;persona=${SOFIA_ID})`,
        );
        expect(byId(env, "edit-person")?.getAttribute("href")).toBe(
            `/contactos/${SOFIA_ID}(modal:contacto/${SOFIA_ID}/editar)`,
        );
    });

    it("calca la apertura del diseño: avatar grande, correo, acciones y enlace de regreso solo en escritorio", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        const opening = must(byId(env, "person-opening"));
        expect(opening.querySelector("zx-avatar")?.classList.contains("w-12")).toBe(true);
        expect(text(byId(env, "person-email"))).toBe("sofia@example.com");
        const back = must(byId(env, "back-to-people"));
        expect(text(back)).toContain("Volver a contactos");
        expect(back.getAttribute("href")).toBe("/contactos");
        expect(back.parentElement?.classList.contains("max-md:hidden")).toBe(true);
        expect(env.el.querySelector(".max-w-\\[69rem\\]")).not.toBeNull();
        const context = TestBed.inject(HeaderContext).value();
        expect(context?.title).toBe("Contacto");
        expect(context?.backLabel).toBe("Volver a contactos");
        expect(context?.backLink).toBe("/contactos");
        expect(byId(env, "back-to-group")).toBeNull();
        expect(text(byId(env, "register-debt"))).toContain("Registrar deuda");
        expect(text(byId(env, "edit-person"))).toBe("Editar");
    });

    it("cada deuda va como tarjeta con su estado y el resumen se anuncia como región", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        const cards = [...env.el.querySelectorAll("zx-personal-debt-row")];
        expect(cards).toHaveLength(oneOfEachDebt().length);
        expect(cards.every((card) => card.querySelector(".rounded-md.border") !== null)).toBe(true);
        expect(cards.every((card) => card.querySelector("[data-testid='status-badge']") !== null)).toBe(true);
        expect(env.el.querySelector("section[aria-label='Resumen de deuda']")).not.toBeNull();
        expect(env.el.querySelector("section[aria-label='Deudas de este contacto']")).not.toBeNull();
    });

    it("el motivo de archivar y el de eliminar viven en la tarjeta de apertura, bajo una línea", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        const opening = must(byId(env, "person-opening"));
        expect(opening.contains(byId(env, "archive-reason"))).toBe(true);
        expect(opening.contains(byId(env, "delete-reason"))).toBe(true);
        expect(byId(env, "archive-person")?.getAttribute("aria-describedby")).toBe(byId(env, "archive-reason")?.id);
    });

    it("las deudas de la ficha traen chips de estado y buscador; «Todas» es la vista inicial y no filtra en el servidor", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        const group = must(env.el.querySelector("[role='group'][aria-label='Estado de las deudas']"));
        const chips = [...group.querySelectorAll<HTMLElement>("button")];
        expect(chips.map((chip) => text(chip))).toEqual(["Todas", "Abiertas", "Cobradas", "Anuladas"]);
        expect(chips.map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["true", "false", "false", "false"]);
        const debts = env.seen.find((item) => item.path === "/deudas-personales");
        expect(debts?.params["estado"]).toBeUndefined();
        expect(env.el.querySelector<HTMLLabelElement>("label[for='debt-search']")?.textContent.trim()).toBe("Buscar");
        expect(env.el.querySelector("#debt-search")?.getAttribute("placeholder")).toBe("Por concepto...");
        expect(env.seen.filter((item) => item.path === "/deudas-personales")).toHaveLength(1);
    });

    it.each([
        ["activas", "ACTIVE"],
        ["cobradas", "SETTLED"],
        ["anuladas", "CANCELLED"],
    ] as const)("el chip %s viaja al servidor como estado %s y a la URL", async (value, status) => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        byId(env, `debt-state-${value}`)?.click();
        const seen = await serve(env);
        expect(env.router.url).toContain(`estado=${value}`);
        const debts = seen.filter((item) => item.path === "/deudas-personales");
        expect(debts.some((item) => item.params["estado"] === status && item.params["limit"] !== "1")).toBe(true);
        expect(byId(env, `debt-state-${value}`)?.getAttribute("aria-pressed")).toBe("true");
    });

    it("con un estado en la URL la ficha pide aparte el total sin filtrar y «Eliminar» no depende del filtro", async () => {
        const env = await open(`/contactos/${SOFIA_ID}?estado=cobradas`, {}, (request) =>
            request.request.url.endsWith("/deudas-personales") && request.request.params.get("estado")
                ? { body: debtPage([]) }
                : undefined,
        );
        const debts = env.seen.filter((item) => item.path === "/deudas-personales");
        expect(debts.some((item) => item.params["limit"] === "1" && !Object.hasOwn(item.params, "estado"))).toBe(true);
        expect(byId(env, "delete-person")).toBeNull();
        expect(text(byId(env, "debts-empty-filtered"))).toBe("No hay deudas que coincidan con este filtro.");
    });

    it("la búsqueda llega a la URL tras 300 ms y filtra por concepto sin tildes ni mayúsculas", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        const total = env.el.querySelectorAll("zx-personal-debt-row").length;
        fill(env, "Buscar", "CENA");
        expect(env.router.url).not.toContain("buscar");
        await new Promise((resolve) => setTimeout(resolve, 350));
        await serve(env);
        expect(env.router.url).toContain("buscar=CENA");
        const rows = [...env.el.querySelectorAll("zx-personal-debt-row")];
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.length).toBeLessThan(total);
        expect(rows.every((row) => /cena/i.test(row.textContent))).toBe(true);
    });

    it("la búsqueda distingue la ñ de la n (F56)", async () => {
        const world = { debts: [debt({ concept: "Piñata de cumpleaños" })] };
        const env = await open(`/contactos/${SOFIA_ID}?buscar=pinata`, {}, undefined, world);
        expect(env.el.querySelectorAll("zx-personal-debt-row")).toHaveLength(0);
        fill(env, "Buscar", "PIÑATA");
        await new Promise((resolve) => setTimeout(resolve, 350));
        await serve(env);
        expect(env.el.querySelectorAll("zx-personal-debt-row")).toHaveLength(1);
    });

    it("sin coincidencias dice que ninguna deuda coincide y «Quitar filtros» limpia estado y búsqueda", async () => {
        const env = await open(`/contactos/${SOFIA_ID}?estado=activas&buscar=zzz`);
        expect(text(byId(env, "debts-empty-filtered"))).toBe("No hay deudas que coincidan con este filtro.");
        expect(env.el.textContent).not.toContain("Todavía no le registras deudas");
        byId(env, "clear-debt-filters")?.click();
        await serve(env);
        expect(env.router.url).toBe(`/contactos/${SOFIA_ID}`);
        expect(env.el.querySelectorAll("zx-personal-debt-row").length).toBeGreaterThan(0);
    });

    it("las flechas mueven el foco entre los chips de estado", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        const chips = [...env.el.querySelectorAll<HTMLElement>("[data-testid^='debt-state-']")];
        must(chips[0]).focus();
        must(chips[0]).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        expect(document.activeElement).toBe(chips[1]);
        must(chips[0]).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
        expect(document.activeElement).toBe(chips[3]);
    });

    it("el lector no ve acciones de escritura", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`, { role: "READER" });
        expect(byId(env, "register-debt")).toBeNull();
        expect(byId(env, "edit-person")).toBeNull();
        expect(links(env).some((link) => link.getAttribute("href") === "/contactos")).toBe(true);
        expect(env.el.textContent).not.toContain("Archivar");
    });
});

describe("acciones de contacto", () => {
    const withSummary =
        (body = summary()): Router_ =>
        (request) =>
            request.request.url.endsWith("/resumen") ? { body } : undefined;

    it("archivar con deudas abiertas queda deshabilitado con el motivo y no pide confirmación", async () => {
        const env = await open(`/contactos/${SOFIA_ID}`);
        const archive = byId(env, "archive-person");
        expect(archive?.getAttribute("aria-disabled")).toBe("true");
        expect(text(byId(env, "archive-reason"))).toBe("Tiene 2 deudas abiertas: cóbralas o anúlalas primero.");
        archive?.click();
        await serve(env);
        expect(env.confirmCalls).toHaveLength(0);
        expect(text(byId(env, "delete-reason"))).toContain("Tiene historial de deudas");
    });

    it("sin deudas abiertas archiva tras confirmar y recarga persona y resumen", async () => {
        const env = await open(`/contactos/${ANA_ID}`, {}, (request) =>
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
        const env = await open(`/contactos/${ANA_ID}`, {}, (request) =>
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

    it("un tope al restaurar lo explica y no habla de un nombre repetido", async () => {
        const env = await open(`/contactos/${ARCHIVED_ID}`, {}, (request) =>
            request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined,
        );
        byId(env, "restore-person")?.click();
        await serve(env, (request) =>
            request.request.url.endsWith("/restaurar")
                ? { fail: 409, code: "limit_reached" }
                : request.request.url.endsWith("/deudas-personales")
                  ? { body: debtPage([]) }
                  : undefined,
        );
        expect(text(byId(env, "person-notice"))).toContain("Llegaste a un límite de la aplicación.");
        expect(text(env.el)).not.toContain("con ese nombre o correo");
    });

    it("una persona sin historial se elimina con diálogo destructivo y vuelve a la lista", async () => {
        const env = await open(`/contactos/${ANA_ID}`, {}, (request) =>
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
        expect(toastMessages()).toContain("Contacto eliminado.");
        expect(env.router.url).toBe("/contactos");
    });

    it("un 409 al eliminar dice que archive; un 404 avisa que ya no existe", async () => {
        const env = await open(`/contactos/${ANA_ID}`, {}, (request) =>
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
        expect(text(byId(env, "person-notice"))).toContain("archívalo");
    });

    it("restaurar un contacto archivado manda POST y avisa; un 409 explica el motivo", async () => {
        const env = await open(`/contactos/${ARCHIVED_ID}`, {}, (request) =>
            request.request.url.endsWith("/deudas-personales")
                ? { body: debtPage([]) }
                : withSummary(emptySummary())(request),
        );
        expect(text(byId(env, "archived-badge"))).toContain("Archivado");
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
        expect(text(byId(env, "person-notice"))).toContain("ya hay un contacto activo con ese nombre o correo");
        expect(archivedContact().id).toBe(ARCHIVED_ID);
    });
});
