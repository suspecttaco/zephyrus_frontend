import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { ActiveGroup } from "@app/core/groups";
import {
    ANA_ID,
    group,
    groupPage,
    GROUP_ID,
    LUIS_ID,
    member,
    OTHER_GROUP_ID,
    trio,
} from "@app/core/groups/group-fixtures";
import { HeaderContext, ModalOutcome, ToastService } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import type { GlobalRole } from "@app/core/auth";
import { GroupsListPageComponent } from "./groups-list-page.component";
import { baseProviders, failure, flushActive, GROUPS_URL, resetBody, settle, testAuth } from "./groups-testing";

const FAMILIA = group({ name: "Familia Gómez", description: "Gastos de la casa" });
const CASA = group({ id: OTHER_GROUP_ID, name: "Casa de playa", description: null });

async function setup(role: GlobalRole = "MEMBER", url = "/grupo") {
    const auth = testAuth(role);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "grupo", component: GroupsListPageComponent },
                { path: "grupo/:id", children: [] },
            ]),
            ...baseProviders(auth, vi.fn()),
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(url);
    const el = harness.fixture.nativeElement as HTMLElement;
    return { harness, http, el, auth, fixture: harness.fixture };
}

type Env = Awaited<ReturnType<typeof setup>>;

const listRequests = (http: HttpTestingController) =>
    http.match((r) => r.url === GROUPS_URL && r.params.get("limit") === "20");

async function load(env: Env, groups = [FAMILIA, CASA], patch: Partial<{ page: number; totalPages: number }> = {}) {
    const [request] = listRequests(env.http);
    request.flush(groupPage(groups, patch));
    await settle(env.fixture);
}

async function members(env: Env, id: string, data: ReturnType<typeof trio>) {
    env.http.expectOne(`${GROUPS_URL}/${id}/miembros`).flush({ data });
    await settle(env.fixture);
}

afterEach(() => {
    TestBed.inject(ToastService).clear();
    resetBody();
});

const opening = (env: Env) => query(env.el, "[data-testid='groups-opening']");
const listSection = (env: Env) => query(env.el, "section[aria-labelledby='groups-list-heading']");
const cards = (env: Env) => [...env.el.querySelectorAll("zx-group-card")];

describe("GroupsListPageComponent: apertura", () => {
    it("pide 20 por página ordenados por nombre", async () => {
        const env = await setup();
        const [request] = listRequests(env.http);
        expect(request.request.params.get("page")).toBe("1");
        expect(request.request.params.get("sortBy")).toBe("name");
        expect(request.request.params.get("order")).toBe("asc");
        request.flush(groupPage([FAMILIA]));
        await settle(env.fixture);
    });

    it("la tarjeta de apertura trae kicker, título, subtítulo y «Nuevo grupo» con las medidas del mockup", async () => {
        const env = await setup();
        await load(env);
        const card = opening(env);
        for (const name of [
            "rounded-lg",
            "border",
            "border-outline-variant",
            "bg-surface",
            "p-gutter-md",
            "md:p-gutter-xl",
        ]) {
            expect(card.classList.contains(name), name).toBe(true);
        }
        const kicker = query(card, "span.uppercase");
        expect(kicker.textContent.trim()).toBe("Hogar · Grupos");
        for (const name of ["font-label", "text-label-md", "tracking-wider", "text-on-surface-variant"]) {
            expect(kicker.classList.contains(name), name).toBe(true);
        }
        expect(query(card, "p").textContent.trim()).toBe("Tus grupos y los roles que tienes en cada uno.");
        const create = query(card, "a[data-testid='new-group']");
        expect(create.getAttribute("href")).toBe("/grupo(modal:grupo/nuevo)");
        expect(create.textContent).toContain("add");
        expect(create.textContent).toContain("Nuevo grupo");
        for (const name of [
            "min-h-11",
            "px-gutter-md",
            "rounded-full",
            "bg-primary",
            "text-on-primary",
            "max-md:hidden",
        ]) {
            expect(create.classList.contains(name), name).toBe(true);
        }
    });

    it("el título es un h1 de escritorio solo para lectores en móvil y un h2 visible bajo 768 px", async () => {
        const env = await setup();
        await load(env);
        const h1 = query(opening(env), "h1");
        expect(h1.textContent.trim()).toBe("Grupo familiar");
        for (const name of ["font-headline", "text-headline-lg", "max-md:sr-only"]) {
            expect(h1.classList.contains(name), name).toBe(true);
        }
        const h2 = query(opening(env), "h2");
        expect(h2.textContent.trim()).toBe("Grupo familiar");
        expect(h2.classList.contains("text-display-lg-mobile")).toBe(true);
        expect(h2.classList.contains("md:hidden")).toBe(true);
        expect(h2.getAttribute("aria-hidden")).toBe("true");
        expect(env.el.querySelectorAll("h1")).toHaveLength(1);
    });

    it("el host y el contenedor calcan el ancho del mockup (max-w-6xl con su relleno de 24 px)", async () => {
        const env = await setup();
        await load(env);
        const host = query(env.el, "zx-groups-list-page");
        for (const name of ["md:mx-2", "lg:-mx-2", "md:pt-gutter-md", "lg:pt-0"]) {
            expect(host.classList.contains(name), name).toBe(true);
        }
        const container = query(env.el, "zx-groups-list-page > div");
        expect(container.classList.contains("max-w-[69rem]")).toBe(true);
        expect(container.classList.contains("gap-gutter-lg")).toBe(true);
    });

    it("móvil: «Secciones del hogar» con tres chips de 44 px y desplazamiento horizontal, solo bajo 768 px", async () => {
        const env = await setup();
        await load(env);
        const section = query(env.el, "section[aria-label='Secciones del hogar']");
        for (const name of ["flex", "items-center", "gap-gutter-sm", "overflow-x-auto", "pb-1", "md:hidden"]) {
            expect(section.classList.contains(name), name).toBe(true);
        }
        const chips = [...section.querySelectorAll("a")];
        expect(chips.map((a) => [spacedText(a), a.getAttribute("href")])).toEqual([
            ["Gastos del grupo", "/gastos-grupo"],
            ["Balances", "/balances"],
            ["Liquidaciones", "/liquidaciones"],
        ]);
        expect(chips.map((a) => a.querySelector(".material-symbols-outlined")?.textContent)).toEqual([
            "receipt_long",
            "balance",
            "handshake",
        ]);
        for (const chip of chips) {
            for (const name of ["min-h-11", "px-gutter-md", "shrink-0", "rounded-full", "text-label-md"]) {
                expect(chip.classList.contains(name), name).toBe(true);
            }
        }
    });

    it("la cabecera del shell en móvil trae «Hogar» sin regreso y «Nuevo grupo» como acción", async () => {
        const env = await setup();
        await load(env);
        const context = TestBed.inject(HeaderContext).value();
        expect(context?.title).toBe("Hogar");
        expect(context?.backLink).toBeUndefined();
        expect(context?.action).toEqual({
            label: "Nuevo grupo",
            icon: "add",
            link: [{ outlets: { modal: ["grupo", "nuevo"] } }],
        });
    });

    it("un lector global no ve «Nuevo grupo» ni en la tarjeta ni en la cabecera del shell", async () => {
        const env = await setup("READER");
        await load(env, [FAMILIA, CASA]);
        expect(env.el.querySelector("a[href*='modal:grupo']")).toBeNull();
        expect(TestBed.inject(HeaderContext).value()?.action).toBeUndefined();
    });
});

describe("GroupsListPageComponent: tarjetas", () => {
    it("mientras carga muestra el esqueleto con aria-busy y luego lo quita", async () => {
        const env = await setup();
        env.fixture.detectChanges();
        expect(env.el.querySelector("zx-groups-skeleton")).not.toBeNull();
        expect(listSection(env).getAttribute("aria-busy")).toBe("true");
        await load(env);
        expect(env.el.querySelector("zx-groups-skeleton")).toBeNull();
        expect(listSection(env).getAttribute("aria-busy")).toBe("false");
    });

    it("la cuadrícula es 1, 2 y 3 columnas con gap-gutter-md y se llama «Lista de grupos»", async () => {
        const env = await setup();
        await load(env);
        const grid = query(env.el, "ul[aria-label='Lista de grupos']");
        for (const name of ["grid", "grid-cols-1", "md:grid-cols-2", "lg:grid-cols-3", "gap-gutter-md"]) {
            expect(grid.classList.contains(name), name).toBe(true);
        }
    });

    it("cada tarjeta calca el mockup: article p-lg, nombre, línea «Creado el … · n miembros» y pie con «Ver detalle»", async () => {
        const env = await setup();
        await load(env);
        await members(env, GROUP_ID, trio());
        await members(env, OTHER_GROUP_ID, [member(LUIS_ID, "GROUP_ADMIN"), member(ANA_ID, "MEMBER")]);
        const article = query(cards(env)[0], "article");
        for (const name of [
            "rounded-lg",
            "border",
            "bg-surface",
            "p-gutter-md",
            "md:p-gutter-lg",
            "justify-between",
            "gap-gutter-md",
        ]) {
            expect(article.classList.contains(name), name).toBe(true);
        }
        expect(cards(env).map((card) => card.querySelector("h2")?.textContent.trim())).toEqual([
            "Familia Gómez",
            "Casa de playa",
        ]);
        expect(query(article, "h2").classList.contains("[overflow-wrap:anywhere]")).toBe(true);
        const line = query(article, "p.tabular-nums");
        expect(spacedText(line)).toMatch(/^Creado el 10 dic\.? 2026 · 3 miembros$/);
        expect(cards(env)[1]?.querySelector("p.tabular-nums")?.textContent).toContain("· 2 miembros");
        const footer = query(article, "div.border-t");
        for (const name of ["pt-gutter-md", "border-outline-variant", "justify-between"]) {
            expect(footer.classList.contains(name), name).toBe(true);
        }
        const link = query(footer, "a");
        expect(link.getAttribute("href")).toBe(`/grupo/${GROUP_ID}`);
        expect(link.textContent).toContain("Ver detalle");
        expect(link.textContent).toContain("arrow_forward");
        for (const name of ["min-h-11", "md:min-h-10", "text-primary", "hover:underline"]) {
            expect(link.classList.contains(name), name).toBe(true);
        }
    });

    it("el rol llega de los miembros: insignia «Administrador» con bolt o «Miembro», y mientras tanto un esqueleto", async () => {
        const env = await setup();
        await load(env);
        expect(cards(env)[0]?.querySelector("[data-testid='roster-loading']")).not.toBeNull();
        await members(env, GROUP_ID, trio());
        await members(env, OTHER_GROUP_ID, [member(LUIS_ID, "GROUP_ADMIN"), member(ANA_ID, "MEMBER")]);
        expect(cards(env)[0]?.querySelector("[data-testid='roster-loading']")).toBeNull();
        const admin = query(cards(env)[0], "zx-group-chip");
        expect(spacedText(admin)).toBe("Administrador");
        expect(admin.textContent).toContain("bolt");
        expect(admin.classList.contains("bg-primary-container")).toBe(true);
        expect(spacedText(query(cards(env)[1] as HTMLElement, "zx-group-chip"))).toBe("Miembro");
    });

    it("la descripción del grupo ya no se pinta en la tarjeta", async () => {
        const env = await setup();
        await load(env, [FAMILIA]);
        expect(env.el.textContent).not.toContain("Gastos de la casa");
        expect(env.el.querySelector("zx-group-card p.line-clamp-1")).toBeNull();
    });

    it("«Activo» solo en el hogar activo y no existe «Hacer activo»", async () => {
        const env = await setup();
        await flushActive(env.http, [FAMILIA, CASA]);
        await load(env);
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(OTHER_GROUP_ID);
        expect(cards(env)[0]?.textContent).not.toContain("Activo");
        const chip = query(cards(env)[1], "zx-group-chip");
        expect(spacedText(chip)).toBe("Activo");
        expect(chip.textContent).toContain("check_circle");
        expect(chip.classList.contains("bg-success-container")).toBe(true);
        expect(env.el.textContent).not.toContain("Hacer activo");
        expect(env.el.querySelector("zx-group-card button")).toBeNull();
    });

    it("«Ver detalle» de otro grupo lo activa, avisa «Hogar activo: {grupo}» y abre su detalle", async () => {
        const env = await setup();
        await flushActive(env.http, [FAMILIA, CASA]);
        await load(env);
        const active = TestBed.inject(ActiveGroup);
        expect(active.activeId()).toBe(OTHER_GROUP_ID);
        const first = query(cards(env)[0], "a[data-testid='group-detail-link']");
        first.click();
        await settle(env.fixture);
        expect(active.activeId()).toBe(GROUP_ID);
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        ).toEqual(["Hogar activo: Familia Gómez"]);
        expect(TestBed.inject(Router).url).toBe(`/grupo/${GROUP_ID}`);
    });

    it("«Ver detalle» del grupo que ya es el activo solo navega: sin aviso", async () => {
        const env = await setup();
        await flushActive(env.http, [FAMILIA, CASA]);
        await load(env);
        query(cards(env)[1], "a[data-testid='group-detail-link']").click();
        await settle(env.fixture);
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(OTHER_GROUP_ID);
        expect(TestBed.inject(ToastService).toasts()).toHaveLength(0);
        expect(TestBed.inject(Router).url).toBe(`/grupo/${OTHER_GROUP_ID}`);
    });

    it("pide los miembros de a lo más 4 grupos a la vez", async () => {
        const env = await setup();
        const many = Array.from({ length: 6 }, (_, i) => group({ id: `g${String(i)}`, name: `Grupo ${String(i)}` }));
        await load(env, many);
        expect(env.http.match((r) => r.url.endsWith("/miembros"))).toHaveLength(4);
    });

    it("si falla la consulta de miembros la tarjeta se muestra sin rol ni conteo y sin error visible", async () => {
        const env = await setup();
        await load(env, [FAMILIA]);
        const { body, init } = failure(500, "internal_server_error");
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}/miembros`).flush(body, init);
        await settle(env.fixture);
        const card = query(env.el, "zx-group-card");
        expect(card.textContent).toContain("Familia Gómez");
        expect(card.textContent).not.toContain("miembros");
        expect(card.querySelector("[data-testid='roster-loading']")).toBeNull();
        expect(env.el.querySelector("zx-error-state")).toBeNull();
    });

    it("el administrador global que no es miembro ve el grupo sin leyenda ni insignia de rol", async () => {
        const env = await setup("HOUSEHOLD_ADMIN");
        await load(env, [FAMILIA]);
        await members(env, GROUP_ID, [member(LUIS_ID, "GROUP_ADMIN")]);
        expect(env.el.querySelector("[data-testid='system-admin-legend']")).toBeNull();
        expect(env.el.textContent).not.toContain("administrador del sistema");
        expect(query(env.el, "zx-group-card").querySelector("zx-group-chip")).toBeNull();
    });
});

describe("GroupsListPageComponent: vacío y errores", () => {
    it("sin grupos y con escritura calca el vacío: cabecera plana en max-w-7xl y tarjeta max-w-lg con «Nuevo grupo»", async () => {
        const env = await setup();
        await load(env, []);
        const container = query(env.el, "zx-groups-list-page > div");
        expect(container.classList.contains("max-w-[77rem]")).toBe(true);
        expect(container.classList.contains("md:gap-gutter-xl")).toBe(true);
        const flat = opening(env);
        for (const name of ["md:border-0", "md:bg-transparent", "md:p-0", "md:items-end"]) {
            expect(flat.classList.contains(name), name).toBe(true);
        }
        expect(query(flat, "span.uppercase").classList.contains("md:hidden")).toBe(true);
        expect(query(flat, "a[data-testid='new-group']").classList.contains("px-gutter-lg")).toBe(true);
        const empty = query(env.el, "[data-testid='groups-empty']");
        for (const name of [
            "w-full",
            "max-w-lg",
            "rounded-lg",
            "border",
            "bg-surface",
            "p-gutter-xl",
            "text-center",
            "gap-gutter-md",
        ]) {
            expect(empty.classList.contains(name), name).toBe(true);
        }
        expect(empty.classList.contains("rounded-xl")).toBe(false);
        const icon = query(empty, "div.rounded-full");
        for (const name of ["h-12", "w-12", "bg-primary-container", "text-on-primary-container"]) {
            expect(icon.classList.contains(name), name).toBe(true);
        }
        expect(icon.textContent).toContain("groups");
        expect(query(empty, "h2").textContent.trim()).toBe("Todavía no perteneces a ningún grupo");
        expect(query(empty, "p").textContent.trim()).toBe(
            "Crea tu primer grupo para compartir gastos con tu familia o con quienes vives.",
        );
        const create = query(empty, "a[data-testid='new-group-empty']");
        expect(create.getAttribute("href")).toBe("/grupo(modal:grupo/nuevo)");
        expect(spacedText(create)).toBe("Nuevo grupo");
        expect(create.classList.contains("px-gutter-lg")).toBe(true);
    });

    it("con grupos la apertura sigue siendo tarjeta y el contenedor mide max-w-6xl", async () => {
        const env = await setup();
        await load(env);
        expect(opening(env).classList.contains("md:border-0")).toBe(false);
        expect(query(env.el, "zx-groups-list-page > div").classList.contains("max-w-[69rem]")).toBe(true);
    });

    it("sin grupos y sin escritura solo explica cómo aparecerá uno", async () => {
        const env = await setup("READER");
        await load(env, []);
        const empty = query(env.el, "[data-testid='groups-empty']");
        expect(empty.textContent).toContain("Cuando alguien te agregue a un grupo, aparecerá aquí.");
        expect(empty.querySelector("a")).toBeNull();
    });

    it("con error 500 muestra el estado de error y «Reintentar» repite la consulta", async () => {
        const env = await setup();
        const { body, init } = failure(500, "internal_server_error");
        listRequests(env.http)[0]?.flush(body, init);
        await settle(env.fixture);
        const state = query(env.el, "zx-error-state");
        const retry = [...state.querySelectorAll("button")].find((b) => b.textContent.trim() === "Reintentar");
        retry?.click();
        await settle(env.fixture);
        expect(env.el.querySelector("zx-groups-skeleton")).not.toBeNull();
        await load(env, [FAMILIA]);
        expect(env.el.querySelector("zx-error-state")).toBeNull();
        expect(env.el.querySelectorAll("zx-group-card")).toHaveLength(1);
    });

    it("la respuesta tardía de un intento anterior se descarta", async () => {
        const env = await setup();
        const [first] = listRequests(env.http);
        await env.harness.navigateByUrl("/grupo?pagina=2");
        const [second] = listRequests(env.http);
        second.flush(groupPage([CASA], { page: 2, totalPages: 2 }));
        await settle(env.fixture);
        first.flush(groupPage([FAMILIA]));
        await settle(env.fixture);
        const names = [...env.el.querySelectorAll("zx-group-card h2")].map((h) => h.textContent.trim());
        expect(names).toEqual(["Casa de playa"]);
    });
});

describe("GroupsListPageComponent: paginación", () => {
    it("solo aparece con más de una página; «Siguiente» pone pagina=2 en la URL y pide esa página", async () => {
        const env = await setup();
        await load(env, [FAMILIA], { totalPages: 3 });
        expect(env.el.querySelector("zx-pagination")).toBeNull();
        const pager = query(env.el, "[data-testid='groups-pager'] zx-movements-pager");
        expect(pager.querySelector("[data-testid='pager-status']")?.textContent.trim()).toBe("Página 1 de 3");
        query(pager, "[data-testid='pager-next']").click();
        await settle(env.fixture);
        expect(TestBed.inject(Router).url).toBe("/grupo?pagina=2");
        const [request] = listRequests(env.http);
        expect(request.request.params.get("page")).toBe("2");
        expect(request.request.params.get("limit")).toBe("20");
    });

    it("con una sola página no hay paginador", async () => {
        const env = await setup();
        await load(env);
        expect(env.el.querySelector("zx-movements-pager")).toBeNull();
    });

    it("una página mayor que totalPages lleva a la última", async () => {
        const env = await setup("MEMBER", "/grupo?pagina=9");
        await load(env, [], { page: 9, totalPages: 3 });
        await settle(env.fixture);
        expect(TestBed.inject(Router).url).toBe("/grupo?pagina=3");
        expect(listRequests(env.http)[0]?.request.params.get("page")).toBe("3");
    });

    it("al cambiar de página el foco pasa al encabezado de la lista", async () => {
        const env = await setup();
        await load(env, [FAMILIA], { totalPages: 2 });
        query(env.el, "[data-testid='pager-next']").click();
        await settle(env.fixture);
        listRequests(env.http)[0]?.flush(groupPage([CASA], { page: 2, totalPages: 2 }));
        await settle(env.fixture);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(document.activeElement?.id).toBe("groups-list-heading");
    });
});

describe("GroupsListPageComponent: movimiento", () => {
    it("la cuadrícula aparece con el fundido y las tarjetas entran escalonadas", async () => {
        const env = await setup();
        await load(env);
        expect(query(env.el, "ul[aria-label='Lista de grupos']").classList.contains("zx-content-in")).toBe(true);
        const items = [...env.el.querySelectorAll<HTMLElement>("ul > li.zx-item-in")];
        expect(items.map((item) => item.style.getPropertyValue("--zx-index"))).toEqual(["0", "1"]);
    });

    it("la tarjeta de vacío aparece con el fundido", async () => {
        const env = await setup();
        await load(env, []);
        expect(query(env.el, "[data-testid='groups-empty']").parentElement?.classList.contains("zx-content-in")).toBe(
            true,
        );
    });

    it("al darse de baja un grupo su tarjeta sale con la animación de elemento", async () => {
        const env = await setup();
        await flushActive(env.http, [FAMILIA, CASA]);
        await load(env);
        TestBed.inject(ActiveGroup).drop(GROUP_ID);
        env.fixture.detectChanges();
        await settle(env.fixture);
        const items = [...env.el.querySelectorAll("li")];
        const removed = items.find((li) => li.querySelector("h2")?.textContent.trim() === "Familia Gómez");
        expect(removed === undefined || removed.classList.contains("zx-item-out")).toBe(true);
        const kept = items.find((li) => li.querySelector("h2")?.textContent.trim() === "Casa de playa");
        expect(kept?.classList.contains("zx-item-out")).toBe(false);
    });
});

describe("GroupsListPageComponent: refresco por el modal", () => {
    it("group-saved recarga la página actual sin vaciar la lista y muestra el grupo nuevo", async () => {
        const env = await setup();
        await load(env);
        expect(cards(env)).toHaveLength(2);
        TestBed.inject(ModalOutcome).emit({ type: "group-saved", id: GROUP_ID });
        await settle(env.fixture);
        expect(cards(env)).toHaveLength(2);
        const [request] = listRequests(env.http);
        expect(request.request.params.get("page")).toBe("1");
        request.flush(groupPage([FAMILIA, CASA, group({ id: "dddddddd-dddd-4ddd-8ddd-dddddddd0003", name: "Zeta" })]));
        await settle(env.fixture);
        expect(cards(env)).toHaveLength(3);
        expect(env.el.textContent).toContain("Zeta");
    });

    it("otros eventos del modal no recargan la lista", async () => {
        const env = await setup();
        await load(env);
        TestBed.inject(ModalOutcome).emit({ type: "expense-saved", id: "e1" });
        await settle(env.fixture);
        expect(listRequests(env.http)).toHaveLength(0);
    });
});
