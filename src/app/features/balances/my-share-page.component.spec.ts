import { TestBed } from "@angular/core/testing";
import { anaShare, linePage, luisShare, MARIANA_ID, reaShare } from "@app/core/balances/balances-fixtures";
import { ActiveGroup } from "@app/core/groups";
import { ANA_ID, group, GROUP_ID, LUIS_ID, member, OTHER_GROUP_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { query } from "@app/testing/dom";
import { answer, buttons, open, resetBody, settle, text, URLS, type Env } from "./balances-testing";

afterEach(() => {
    vi.restoreAllMocks();
    resetBody();
});

const URL = "/balances/mi-parte";
const rowsOf = (env: Env, selector: string) => [...env.el.querySelectorAll(selector)].map(text);
const NO_LINES = { detail: { body: linePage([]) } };

describe("Mi parte: resumen personal (R6)", () => {
    it("Ana: «Te deben $80.00» con sus dos cifras, personas, origen y pagos pendientes", async () => {
        const env = await open({ url: URL }, NO_LINES);
        expect(text(query(env.el, "[data-testid='my-share-headline']"))).toBe("Te deben $80.00");
        expect(text(query(env.el, "[data-testid='owed-to-me']"))).toBe("$80.00");
        expect(text(query(env.el, "[data-testid='i-owe']"))).toBe("$0.00");
        expect(rowsOf(env, "[data-testid='person-link']")).toEqual([
            "Miembro ·c3d4 te debe $40.00",
            "Miembro ·7a8b te debe $40.00",
        ]);
        const origins = rowsOf(env, "[data-testid='origin-link']");
        expect(origins).toHaveLength(1);
        expect(origins[0]).toContain("Gastos");
        expect(origins[0]).toContain("2 movimientos");
        expect(origins[0]).toContain("+$80.00");
        expect(rowsOf(env, "[data-testid='pending-row']")).toEqual([
            "Miembro ·7a8b te debe pagar $55.00",
            "Miembro ·c3d4 te debe pagar $25.00",
        ]);
        expect(env.el.textContent).toContain(
            "Según el plan mínimo del hogar; puede diferir de lo que cada persona te debe directamente.",
        );
    });

    it("el origen lleva el desglose «Te deben … · Debes …» en escritorio y en móvil, con el mismo texto", async () => {
        const env = await open({ url: URL }, NO_LINES);
        const desktop = query(env.el, "[data-testid='origin-split']");
        const mobile = query(env.el, "[data-testid='origin-split-mobile']");
        expect(text(desktop)).toBe("Te deben $80.00 · Debes $0.00");
        expect(text(mobile)).toBe("Te deben $80.00 · Debes $0.00");
        expect(desktop.classList.contains("hidden")).toBe(true);
        expect(desktop.classList.contains("md:block")).toBe(true);
        expect(mobile.classList.contains("md:hidden")).toBe(true);
        expect(query(env.el, "[data-testid='origin-link'] .material-symbols-outlined").textContent.trim()).toBe(
            "receipt_long",
        );
    });

    it("las secciones calcan el mockup: titular en span, tarjetas redondeadas y filas con avatar", async () => {
        const env = await open({ url: URL }, NO_LINES);
        const headline = query(env.el, "[data-testid='my-share-headline']");
        expect(headline.tagName).toBe("SPAN");
        expect(headline.classList.contains("text-display-lg-mobile")).toBe(true);
        expect(headline.classList.contains("md:text-headline-lg")).toBe(true);
        const person = query(env.el, "[data-testid='person-link']");
        expect(person.querySelector("zx-avatar")).not.toBeNull();
        expect(query(env.el, "section[aria-label='Por persona']").classList.contains("rounded-lg")).toBe(true);
        expect(query(env.el, "section[aria-label='Por origen']").classList.contains("rounded-lg")).toBe(true);
        expect(query(env.el, "#by-person-heading").tagName).toBe("H2");
    });

    it("un nombre de 200 caracteres sin espacios se parte en las filas de persona", async () => {
        const env = await open({ url: URL }, NO_LINES);
        const label = query(env.el, "[data-testid='person-link'] span.font-label");
        expect(label.classList.contains("[overflow-wrap:anywhere]")).toBe(true);
        expect(query(env.el, "[data-testid='person-link'] > span").classList.contains("min-w-0")).toBe(true);
    });

    it("Luis: «Debes $25.00», «Le debes $40.00 a …», «… te debe $15.00» y «Debes pagar $25.00 a …»", async () => {
        const env = await open(
            { url: URL, me: LUIS_ID, name: "Luis Pérez" },
            { mine: { body: { data: luisShare() } }, ...NO_LINES },
        );
        expect(text(query(env.el, "[data-testid='my-share-headline']"))).toBe("Debes $25.00");
        expect(text(query(env.el, "[data-testid='owed-to-me']"))).toBe("$15.00");
        expect(text(query(env.el, "[data-testid='i-owe']"))).toBe("$40.00");
        expect(rowsOf(env, "[data-testid='person-link']")).toEqual([
            "Le debes $40.00 a Miembro ·a1b2",
            "Miembro ·7a8b te debe $15.00",
        ]);
        expect(rowsOf(env, "[data-testid='pending-row']")).toEqual(["Debes pagar $25.00 a Miembro ·a1b2"]);
    });

    it("Rea está al corriente y los cuatro bloques muestran su vacío", async () => {
        const env = await open(
            { url: URL, me: REA_ID, name: "Rea Díaz" },
            { mine: { body: { data: reaShare() } }, ...NO_LINES },
        );
        expect(text(query(env.el, "[data-testid='my-share-headline']"))).toBe("Estás al corriente");
        expect(text(query(env.el, "[data-testid='by-person-empty']"))).toBe("No tienes saldos con otras personas");
        expect(text(query(env.el, "[data-testid='by-origin-empty']"))).toBe("Todavía no hay movimientos en tu parte");
        expect(text(query(env.el, "[data-testid='pending-empty']"))).toBe("No tienes pagos pendientes");
        expect(text(query(env.el, "[data-testid='owed-to-me']"))).toBe("$0.00");
    });

    it("muestra solo los orígenes con movimientos y explica «Pagos»", async () => {
        const share = anaShare();
        share.byOrigin = share.byOrigin.map((row) =>
            row.origin === "PAYMENT"
                ? { ...row, lineCount: 1, iOweInCents: 4000, netInCents: -4000 }
                : row.origin === "LOAN"
                  ? { ...row, lineCount: 1, owedToMeInCents: 500, netInCents: 500 }
                  : row,
        );
        const env = await open({ url: URL }, { mine: { body: { data: share } }, ...NO_LINES });
        const origins = rowsOf(env, "[data-testid='origin-link']");
        expect(origins).toHaveLength(3);
        expect(origins.map((o) => o.split(" ")[0])).toEqual(["Gastos", "Préstamos", "Pagos"]);
        expect(origins[2]).toContain("1 movimiento");
        expect(origins[2]).toContain("Pagos reúne abonos y liquidaciones que reducen deudas.");
        expect(origins[2]).toContain("-$40.00");
    });

    it("«Pagos» y un origen con neto 0 usan el tono neutro; los demás conservan rojo y verde", async () => {
        const share = anaShare();
        share.byOrigin = share.byOrigin.map((row) => {
            if (row.origin === "PAYMENT") {
                return { ...row, lineCount: 1, iOweInCents: 4000, netInCents: -4000 };
            }
            if (row.origin === "LOAN") {
                return { ...row, lineCount: 2, owedToMeInCents: 500, iOweInCents: 500, netInCents: 0 };
            }
            if (row.origin === "UTILITY") {
                return { ...row, lineCount: 1, iOweInCents: 700, netInCents: -700 };
            }
            return row;
        });
        const env = await open({ url: URL }, { mine: { body: { data: share } }, ...NO_LINES });
        const amounts = new Map(
            [...env.el.querySelectorAll("[data-testid='origin-link']")].map((link) => {
                const amount = query(link, "span.font-mono");
                return [text(link).split(" ")[0], amount.className] as const;
            }),
        );
        expect(amounts.get("Pagos")).toContain("text-on-surface");
        expect(amounts.get("Pagos")).not.toContain("text-error");
        expect(amounts.get("Préstamos")).toContain("text-on-surface");
        expect(amounts.get("Préstamos")).not.toContain("text-success");
        expect(amounts.get("Servicios")).toContain("text-error");
        expect(amounts.get("Gastos")).toContain("text-success");
    });

    it("cada persona enlaza al detalle con ?persona= y cada origen con ?origen=", async () => {
        const env = await open({ url: URL }, NO_LINES);
        const people = [...env.el.querySelectorAll<HTMLAnchorElement>("[data-testid='person-link']")];
        expect(people.map((a) => a.getAttribute("href"))).toEqual([
            `${URL}?persona=${LUIS_ID}`,
            `${URL}?persona=${MARIANA_ID}`,
        ]);
        const origin = query(env.el, "[data-testid='origin-link']");
        expect(origin.getAttribute("href")).toBe(`${URL}?origen=EXPENSE`);
    });

    it("un clic en una persona filtra el detalle sin pedir de nuevo el resumen y reinicia la página", async () => {
        const env = await open(
            { url: `${URL}?pagina=2` },
            { detail: { body: linePage([], { page: 2, total: 60, totalPages: 3 }) } },
        );
        query(env.el, "[data-testid='person-link']").click();
        await settle(env.fixture);
        expect(env.router.url).toBe(`${URL}?persona=${LUIS_ID}`);
        const requests = env.http.match(() => true);
        expect(requests.map((r) => r.request.url.split("?")[0])).toEqual([URLS.detail]);
        expect(requests[0].request.params.get("counterpartyId")).toBe(LUIS_ID);
        expect(requests[0].request.params.get("page")).toBe("1");
    });

    it("un clic en un origen conserva los demás filtros", async () => {
        const env = await open({ url: `${URL}?direccion=i_owe` }, NO_LINES);
        query(env.el, "[data-testid='origin-link']").click();
        await settle(env.fixture);
        expect(env.router.url).toBe(`${URL}?direccion=i_owe&origen=EXPENSE`);
    });

    it("no ofrece acciones de pago", async () => {
        const env = await open({ url: URL });
        const names = buttons(env)
            .filter((b) => b.getAttribute("role") !== "tab")
            .map(text);
        expect(names).not.toContain("Saldar ahora");
        expect(env.el.textContent).not.toContain("Notificar pago");
        expect(env.el.querySelector("a[href*='liquidaciones']")).toBeNull();
    });

    it("con reconciled en false muestra el aviso", async () => {
        const stale = { ...anaShare(), reconciled: false };
        const env = await open({ url: URL }, { mine: { body: { data: stale } }, ...NO_LINES });
        const alert = query(env.el, "zx-my-share-summary zx-alert");
        expect(text(alert)).toBe("Tus cifras se están actualizando; vuelve a consultar en unos segundos.");
        expect(alert.getAttribute("role")).toBe("status");
    });

    it("con reconciled en true no hay aviso", async () => {
        const env = await open({ url: URL }, NO_LINES);
        expect(env.el.querySelector("zx-my-share-summary zx-alert")).toBeNull();
    });

    it("la tarjeta y las filas entran con la animación escalonada", async () => {
        const env = await open({ url: URL }, NO_LINES);
        const items = [...env.el.querySelectorAll("[data-testid='person-link']")].map((a) => a.parentElement);
        expect(items.every((li) => li?.classList.contains("zx-item-in"))).toBe(true);
        expect(items.map((li) => li?.style.getPropertyValue("--zx-index"))).toEqual(["0", "1"]);
        expect(query(env.el, "[data-testid='my-share-headline']").getAttribute("class")).toContain("text-success");
    });
});

describe("Mi parte: estados y permisos (R5, R8)", () => {
    it("mientras llega el resumen muestra el esqueleto", async () => {
        const env = await open({ url: URL }, { mine: "hold", detail: "hold" });
        expect(env.el.querySelector("zx-my-share-summary zx-balances-skeleton")).not.toBeNull();
    });

    it("un 500 muestra el error del resumen con «Reintentar» que repite solo ese pedido", async () => {
        const env = await open({ url: URL }, { mine: { fail: 500 }, ...NO_LINES });
        const summary = query(env.el, "zx-my-share-summary");
        expect(summary.querySelector("zx-error-state")).not.toBeNull();
        [...summary.querySelectorAll("button")].find((b) => text(b) === "Reintentar")?.click();
        await settle(env.fixture);
        expect(env.http.match(() => true).map((r) => r.request.url)).toEqual([URLS.mine]);
    });

    it("un 403 de mi-parte muestra el estado de no miembro, sin descartar el hogar y sin el detalle", async () => {
        const env = await open({ url: URL }, { mine: { fail: 403, code: "forbidden" }, ...NO_LINES });
        expect(text(env.el)).toContain("Mi parte solo existe para quienes pertenecen al hogar");
        expect(env.el.querySelector("zx-my-share-lines")).toBeNull();
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(GROUP_ID);
    });

    it("un 403 del detalle también muestra el estado y no descarta el hogar", async () => {
        const env = await open({ url: URL }, { detail: { fail: 403, code: "forbidden" } });
        expect(text(env.el)).toContain("Mi parte solo existe para quienes pertenecen al hogar");
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(GROUP_ID);
    });

    it("quien no pertenece al hogar (rol nulo) ve el estado y no se pide mi-parte ni el detalle", async () => {
        const env = await open(
            { role: "HOUSEHOLD_ADMIN", me: "99999999-9999-4999-8999-999999999999", name: "Sistema" },
            { members: { body: { data: [member(ANA_ID, "GROUP_ADMIN")] } } },
        );
        expect(text(env.el)).toContain("Balance neto por miembro");
        await env.router.navigateByUrl(URL);
        await settle(env.fixture);
        expect(env.http.match((r) => r.url === URLS.mine || r.url.startsWith(URLS.detail))).toHaveLength(0);
        expect(text(env.el)).toContain("Mi parte solo existe para quienes pertenecen al hogar");
    });

    it("un administrador global no miembro no dispara mi-parte mientras el roster llega", async () => {
        const env = await open(
            { url: URL, role: "HOUSEHOLD_ADMIN", me: "99999999-9999-4999-8999-999999999999", name: "Sistema" },
            { members: "hold", mine: "hold", detail: "hold" },
        );
        expect(env.http.match(URLS.mine)).toHaveLength(0);
        for (const request of env.http.match((r) => r.url === URLS.members)) {
            request.flush({ data: [member(ANA_ID, "GROUP_ADMIN")] });
        }
        await settle(env.fixture);
        expect(env.http.match((r) => r.url === URLS.mine)).toHaveLength(0);
        expect(text(env.el)).toContain("Mi parte solo existe para quienes pertenecen al hogar");
    });

    it("un miembro pide mi-parte una vez que el roster confirma su rol", async () => {
        const env = await open({ url: URL }, { members: "hold", mine: "hold", detail: "hold" });
        expect(env.http.match((r) => r.url === URLS.mine)).toHaveLength(0);
        for (const request of env.http.match((r) => r.url === URLS.members)) {
            request.flush({ data: [member(ANA_ID, "GROUP_ADMIN")] });
        }
        await settle(env.fixture);
        expect(env.http.match((r) => r.url === URLS.mine)).toHaveLength(1);
    });

    it("al cambiar de hogar vuelve a pedir mi-parte del otro hogar y limpia los filtros", async () => {
        const env = await open(
            {
                url: `${URL}?origen=EXPENSE&pagina=2`,
                groups: [group(), group({ id: OTHER_GROUP_ID, name: "Zona norte" })],
            },
            NO_LINES,
        );
        TestBed.inject(ActiveGroup).select(OTHER_GROUP_ID);
        await settle(env.fixture);
        const other = `/api/v1/grupohogares/${OTHER_GROUP_ID}/miembros`;
        for (const request of env.http.match((r) => r.url === other)) {
            request.flush({ data: [member(ANA_ID, "GROUP_ADMIN")] });
        }
        await settle(env.fixture);
        const urls = env.http.match((r) => r.url.includes("/grupos/")).map((r) => r.request.url.split("?")[0]);
        expect(urls).toContain(`/api/v1/grupos/${OTHER_GROUP_ID}/mi-parte`);
        expect(urls).toContain(`/api/v1/grupos/${OTHER_GROUP_ID}/mi-parte/detalle`);
        expect(env.router.url).toBe(URL);
    });

    it("el resumen del hogar anterior no queda visible al cambiar de hogar", async () => {
        const env = await open(
            { url: URL, groups: [group(), group({ id: OTHER_GROUP_ID, name: "Zona norte" })] },
            NO_LINES,
        );
        expect(text(env.el)).toContain("Te deben $80.00");
        TestBed.inject(ActiveGroup).select(OTHER_GROUP_ID);
        await settle(env.fixture);
        expect(text(env.el)).not.toContain("Te deben $80.00");
        await answer(env);
    });
});
