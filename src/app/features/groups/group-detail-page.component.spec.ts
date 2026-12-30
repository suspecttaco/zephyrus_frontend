import { categoryList } from "@app/core/categories/categories-testing";
import { BreakpointObserver } from "@angular/cdk/layout";
import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { of } from "rxjs";
import type { GlobalRole } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import {
    ANA_ID,
    group,
    GROUP_ID,
    LUIS_ID,
    member,
    OTHER_GROUP_ID,
    REA_ID,
    trio,
} from "@app/core/groups/group-fixtures";
import type { Member } from "@app/core/groups";
import { HeaderContext, ModalOutcome, ToastService } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { GroupDetailPageComponent } from "./group-detail-page.component";
import { baseProviders, failure, flushActive, GROUPS_URL, resetBody, settle, testAuth } from "./groups-testing";

const NAMES: Record<string, string> = { [ANA_ID]: "Ana Gómez", [LUIS_ID]: "Luis Pérez", [REA_ID]: "Rea Díaz" };
const MEMBERS_URL = `${GROUPS_URL}/${GROUP_ID}/miembros`;
const toasts = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message);

interface Options {
    role?: GlobalRole;
    me?: string;
    members?: Member[];
    id?: string;
    phone?: boolean;
    fragment?: string;
}

async function setup(options: Options = {}) {
    const confirm = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "grupo", children: [] },
                ...["gastos-grupo", "balances", "deudas", "prestamos", "inversiones", "presupuestos", "listas"].map(
                    (path) => ({ path, children: [] }),
                ),
                ...["actividad", "reportes-hogar"].map((path) => ({ path, children: [] })),
                { path: "grupo/:id", component: GroupDetailPageComponent },
            ]),
            ...baseProviders(
                testAuth(options.role ?? "MEMBER", options.me ?? ANA_ID, NAMES[options.me ?? ANA_ID] ?? "Sistema"),
                confirm,
            ),
            ...(options.phone === true
                ? [{ provide: BreakpointObserver, useValue: { observe: () => of({ matches: true, breakpoints: {} }) } }]
                : []),
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(
        `/grupo/${options.id ?? GROUP_ID}${options.fragment === undefined ? "" : `#${options.fragment}`}`,
    );
    const el = harness.fixture.nativeElement as HTMLElement;
    return { harness, http, el, confirm, fixture: harness.fixture, router: TestBed.inject(Router) };
}

type Env = Awaited<ReturnType<typeof setup>>;

async function open(options: Options = {}) {
    const env = await setup(options);
    env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group());
    env.http.expectOne(MEMBERS_URL).flush({ data: options.members ?? trio() });
    await settle(env.fixture);
    return env;
}

const row = (env: Env, name: string) => query(env.el, `article[aria-label='${name}']`);
const rowNames = (env: Env) =>
    [...env.el.querySelectorAll("zx-member-row article")].map((a) => a.getAttribute("aria-label"));
const buttonByText = (root: ParentNode, text: string) =>
    [...root.querySelectorAll("button, a")].find((b) => b.textContent.trim().includes(text)) as HTMLElement | undefined;

async function choose(env: Env, name: string, value: string) {
    const select = query(row(env, name), "select") as HTMLSelectElement;
    select.value = value;
    select.dispatchEvent(new Event("change"));
    await settle(env.fixture);
}

const noContent = { status: 204, statusText: "No Content" };

afterEach(() => {
    TestBed.inject(ToastService).clear();
    resetBody();
});

describe("GroupDetailPageComponent: lectura", () => {
    it("pide el grupo y los miembros en paralelo y muestra el encabezado", async () => {
        const env = await setup();
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`);
        env.http.expectOne(MEMBERS_URL);
    });

    it("muestra nombre, «3 miembros», la fecha y el rol propio en la tarjeta de cabecera, sin descripción", async () => {
        const env = await open();
        const card = query(env.el, "[data-testid='group-header']");
        expect(query(card, "h1").textContent.trim()).toBe("Familia Gómez");
        expect(query(card, "[data-testid='member-count']").textContent.trim()).toBe("3 miembros");
        expect(spacedText(query(card, "[data-testid='my-role']"))).toBe("Administrador del hogar");
        expect(card.textContent).toMatch(/Creado el 10 dic\.? 2026/);
        expect(env.el.textContent).not.toContain("Gastos de la casa");
        expect(query(env.el, "h2#group-members").textContent.trim()).toBe("Miembros");
    });

    it("el contenedor y el host calcan el ancho del mockup y «Volver a grupos» solo se ve desde 768 px", async () => {
        const env = await open();
        for (const name of ["md:mx-2", "lg:-mx-2", "md:pt-gutter-md", "lg:pt-0"]) {
            expect(query(env.el, "zx-group-detail-page").classList.contains(name), name).toBe(true);
        }
        const container = query(env.el, "zx-group-detail-page > div");
        for (const name of ["mx-auto", "w-full", "max-w-[69rem]", "gap-gutter-lg"]) {
            expect(container.classList.contains(name), name).toBe(true);
        }
        const back = query(env.el, "[data-testid='back-to-groups']");
        expect(back.getAttribute("href")).toBe("/grupo");
        expect(spacedText(back)).toBe("Volver a grupos");
        expect(back.textContent).toContain("arrow_back");
        for (const name of ["min-h-11", "text-label-lg", "text-on-surface-variant", "hover:text-primary"]) {
            expect(back.classList.contains(name), name).toBe(true);
        }
        expect(back.parentElement?.classList.contains("max-md:hidden")).toBe(true);
    });

    it("mientras el grupo no carga «Volver a grupos» se ve en todos los anchos", async () => {
        const env = await setup();
        env.fixture.detectChanges();
        expect(query(env.el, "[data-testid='back-to-groups']").parentElement?.classList.contains("max-md:hidden")).toBe(
            false,
        );
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`);
        env.http.expectOne(MEMBERS_URL);
    });

    it("la cabecera del shell en móvil lleva el nombre, el regreso a grupos e «Invitar» para quien gestiona", async () => {
        await open();
        const context = TestBed.inject(HeaderContext).value();
        expect(context?.title).toBe("Familia Gómez");
        expect(context?.backLink).toBe("/grupo");
        expect(context?.backLabel).toBe("Volver a grupos");
        expect(context?.action).toEqual({
            label: "Invitar",
            icon: "person_add",
            link: [{ outlets: { modal: ["grupo", GROUP_ID, "invitar"] } }],
        });
    });

    it("un lector del grupo no tiene «Miembro» en la cabecera del shell", async () => {
        const env = await open({ me: REA_ID });
        expect(env.el.querySelector("zx-group-header-card")).not.toBeNull();
        expect(TestBed.inject(HeaderContext).value()?.action).toBeUndefined();
    });

    it("con tres miembros, el administrador ve «Tú» solo en su fila y los nombres resueltos", async () => {
        const env = await open();
        expect(rowNames(env)).toEqual(["Ana", "Luis", "Rea"]);
        expect(row(env, "Ana").textContent).toContain("Tú");
        expect(row(env, "Luis").textContent).not.toContain("Tú");
        expect(row(env, "Rea").textContent).not.toContain("Tú");
        expect(env.el.querySelector("[data-testid='member-neutral-avatar']")).toBeNull();
        expect(row(env, "Luis").textContent).toContain("luis@example.com");
        expect(row(env, "Ana").querySelector("zx-avatar")).not.toBeNull();
        expect(row(env, "Luis").textContent).toMatch(/Desde 11 dic\.? 2026/);
    });

    it("para un miembro sin permiso de gestión cada fila trae una insignia de rol", async () => {
        const env = await open({ me: LUIS_ID });
        expect(rowNames(env)).toEqual(["Ana", "Luis", "Rea"]);
        const roles = [...env.el.querySelectorAll("zx-member-row zx-group-chip")].map((b) =>
            b.lastElementChild?.textContent.trim(),
        );
        expect(roles).toEqual(["Administrador del hogar", "Tú", "Miembro", "Lector"]);
    });

    it("con un solo miembro dice «1 miembro»", async () => {
        const env = await open({ members: [member(ANA_ID, "GROUP_ADMIN")] });
        expect(env.el.textContent).toContain("1 miembro");
        expect(env.el.textContent).not.toContain("1 miembros");
    });

    it("no aparece nada de balances, gastos ni liquidaciones", async () => {
        const env = await open();
        for (const text of ["Liquidar", "Balance", "Registrar gasto", "Pagó", "A favor"]) {
            expect(env.el.textContent, text).not.toContain(text);
        }
    });

    it("mientras carga muestra el esqueleto de la tarjeta y de los miembros", async () => {
        const env = await setup();
        env.fixture.detectChanges();
        expect(env.el.querySelectorAll("zx-groups-skeleton")).toHaveLength(1);
        expect(env.el.querySelector("zx-group-header-card")).toBeNull();
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`);
        env.http.expectOne(MEMBERS_URL);
    });

    it("un id que no es UUID muestra «No encontramos este grupo» sin petición", async () => {
        const env = await setup({ id: "abc" });
        await settle(env.fixture);
        env.http.expectNone((r) => r.url.startsWith(`${GROUPS_URL}/`));
        expect(env.el.textContent).toContain("No encontramos este grupo");
    });

    it.each([403, 404])("un %i muestra el mismo estado «No encontramos este grupo»", async (status) => {
        const env = await setup();
        const { body, init } = failure(status, status === 403 ? "forbidden" : "not_found");
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        env.http.expectOne(MEMBERS_URL).flush(body, init);
        await settle(env.fixture);
        expect(query(env.el, "zx-error-state").textContent).toContain("No encontramos este grupo");
        expect(env.el.querySelector("zx-member-list")).toBeNull();
    });

    it("un error de servidor ofrece reintentar y repite las dos consultas", async () => {
        const env = await setup();
        const { body, init } = failure(500, "internal_server_error");
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        env.http.expectOne(MEMBERS_URL).flush(body, init);
        await settle(env.fixture);
        buttonByText(query(env.el, "zx-error-state"), "Reintentar")?.click();
        await settle(env.fixture);
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group());
        env.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(env.fixture);
        expect(query(env.el, "h1").textContent.trim()).toBe("Familia Gómez");
    });

    it("si solo fallan los miembros el encabezado se muestra con un error parcial y reintento", async () => {
        const env = await setup();
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group());
        const { body, init } = failure(500, "internal_server_error");
        env.http.expectOne(MEMBERS_URL).flush(body, init);
        await settle(env.fixture);
        expect(query(env.el, "h1").textContent.trim()).toBe("Familia Gómez");
        expect(query(env.el, "zx-alert").textContent).toContain("No pudimos cargar los miembros.");
        expect(buttonByText(env.el, "Eliminar grupo")).toBeUndefined();
        buttonByText(query(env.el, "zx-alert"), "Reintentar")?.click();
        env.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(env.fixture);
        expect(env.el.querySelector("zx-member-list")).not.toBeNull();
    });

    it("con el grupo cargado y los miembros pendientes los miembros muestran su propio esqueleto", async () => {
        const env = await setup();
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group());
        await settle(env.fixture);
        expect(query(env.el, "h1").textContent.trim()).toBe("Familia Gómez");
        expect(env.el.querySelectorAll("zx-groups-skeleton")).toHaveLength(1);
        expect(env.el.querySelector("zx-member-list")).toBeNull();
        env.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(env.fixture);
        expect(env.el.querySelector("zx-groups-skeleton")).toBeNull();
        expect(env.el.querySelector("zx-member-list")).not.toBeNull();
    });

    it.each([
        ["miembro", "MEMBER"],
        ["lector", "READER"],
    ] as const)(
        "el administrador del sistema que es %s del hogar no tiene acciones de gestión",
        async (_name, role) => {
            const me = "99999999-9999-4999-8999-999999999999";
            const env = await open({
                role: "SYSTEM_ADMIN",
                me,
                members: [member(ANA_ID, "GROUP_ADMIN"), member(me, role)],
            });
            expect(rowNames(env)).toHaveLength(2);
            expect(buttonByText(env.el, "Eliminar grupo")).toBeUndefined();
            expect(buttonByText(env.el, "Editar")).toBeUndefined();
            expect(env.el.querySelector("a[href*='/invitar']")).toBeNull();
            expect(env.el.querySelectorAll("zx-member-row select")).toHaveLength(0);
            expect(env.el.querySelectorAll("zx-member-row button")).toHaveLength(0);
            // El rol Lector del hogar no impide salir; solo lo haría una cuenta Lectora.
            expect(buttonByText(env.el, "Abandonar grupo")).toBeDefined();
        },
    );

    it("el administrador del sistema ante un hogar ajeno ve el estado de sin acceso", async () => {
        const env = await setup({ role: "SYSTEM_ADMIN" });
        const forbidden = failure(403, "forbidden");
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(forbidden.body, forbidden.init);
        env.http.expectOne(MEMBERS_URL).flush(forbidden.body, forbidden.init);
        await settle(env.fixture);
        expect(env.el.textContent).toContain("No encontramos este grupo");
        expect(buttonByText(env.el, "Eliminar grupo")).toBeUndefined();
    });
});

describe("GroupDetailPageComponent: autorización", () => {
    it("el administrador del grupo ve editar, agregar, eliminar, selectores y quitar", async () => {
        const env = await open();
        expect(query(env.el, `a[href='/grupo/${GROUP_ID}(modal:grupo/${GROUP_ID}/editar)']`).textContent).toContain(
            "Editar",
        );
        expect(query(env.el, `a[href='/grupo/${GROUP_ID}(modal:grupo/${GROUP_ID}/invitar)']`).textContent).toContain(
            "Invitar",
        );
        expect(buttonByText(env.el, "Eliminar grupo")).toBeDefined();
        expect(env.el.querySelectorAll("zx-member-row select")).toHaveLength(3);
        expect([...env.el.querySelectorAll("zx-member-row button")].map((b) => b.getAttribute("aria-label"))).toEqual([
            "Quitar a Luis",
            "Quitar a Rea",
        ]);
    });

    it.each([
        ["MEMBER", LUIS_ID],
        ["READER", REA_ID],
    ] as const)("un %s del grupo no ve ninguna acción de escritura pero sí «Abandonar grupo»", async (_role, me) => {
        const env = await open({ me });
        expect(env.el.querySelector(`a[href*='/editar)']`)).toBeNull();
        expect(env.el.querySelector(`a[href*='/invitar)']`)).toBeNull();
        expect(buttonByText(env.el, "Eliminar grupo")).toBeUndefined();
        expect(env.el.querySelector("zx-member-row select")).toBeNull();
        expect(env.el.querySelector("zx-member-row button")).toBeNull();
        expect(buttonByText(env.el, "Abandonar grupo")).toBeDefined();
    });

    it("un lector global que es administrador de un grupo no gestiona (rol global manda)", async () => {
        const env = await open({ role: "READER" });
        expect(buttonByText(env.el, "Eliminar grupo")).toBeUndefined();
        expect(env.el.querySelector("zx-member-row select")).toBeNull();
    });
});

describe("GroupDetailPageComponent: hogar activo", () => {
    const activeChip = (env: Env) =>
        [...env.el.querySelectorAll("[data-testid='group-meta'] zx-group-chip")].find(
            (chip) => spacedText(chip) === "Activo",
        );

    it("el grupo activo muestra la insignia «Activo» y no hay botón «Hacer activo» en ningún caso", async () => {
        const env = await open();
        await flushActive(env.http, [group({ id: OTHER_GROUP_ID, name: "Alfa" }), group()]);
        await settle(env.fixture);
        const active = TestBed.inject(ActiveGroup);
        expect(active.activeId()).toBe(OTHER_GROUP_ID);
        expect(activeChip(env)).toBeUndefined();
        expect(buttonByText(env.el, "Hacer activo")).toBeUndefined();
        active.select(GROUP_ID);
        await settle(env.fixture);
        const chip = activeChip(env);
        expect(chip?.textContent).toContain("check_circle");
        expect(chip?.classList.contains("bg-success-container")).toBe(true);
        expect(buttonByText(env.el, "Hacer activo")).toBeUndefined();
    });

    it("abrir el detalle por su dirección no cambia el hogar activo", async () => {
        const env = await open();
        await flushActive(env.http, [group({ id: OTHER_GROUP_ID, name: "Alfa" }), group()]);
        await settle(env.fixture);
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(OTHER_GROUP_ID);
        expect(toasts()).toEqual([]);
    });
});

describe("GroupDetailPageComponent: enlace a balances", () => {
    const link = (env: Env) => query(env.el, "a[data-testid='view-balances']");

    it("«Ver balances y plan» apunta a /balances", async () => {
        const env = await open();
        expect(spacedText(link(env)).trim()).toBe("Ver balances y plan");
        expect(link(env).getAttribute("href")).toBe("/balances");
        expect(link(env).getAttribute("data-testid")).toBe("view-balances");
    });

    it("con otro hogar activo, el clic selecciona este grupo y navega", async () => {
        const env = await open();
        await flushActive(env.http, [group({ id: OTHER_GROUP_ID, name: "Alfa" }), group()]);
        await settle(env.fixture);
        const active = TestBed.inject(ActiveGroup);
        expect(active.activeId()).toBe(OTHER_GROUP_ID);
        link(env).click();
        await settle(env.fixture);
        expect(active.activeId()).toBe(GROUP_ID);
        expect(env.router.url).toBe("/balances");
    });

    it("con este hogar ya activo, el clic solo navega", async () => {
        const env = await open();
        await flushActive(env.http, [group()]);
        await settle(env.fixture);
        const active = TestBed.inject(ActiveGroup);
        const select = vi.spyOn(active, "select");
        link(env).click();
        await settle(env.fixture);
        expect(select).not.toHaveBeenCalled();
        expect(env.router.url).toBe("/balances");
    });
});

describe("GroupDetailPageComponent: baja del grupo", () => {
    it("el diálogo lleva el título y el texto exactos con el nombre", async () => {
        const env = await open();
        env.confirm.mockResolvedValueOnce(false);
        buttonByText(env.el, "Eliminar grupo")?.click();
        await settle(env.fixture);
        expect(env.confirm).toHaveBeenCalledWith(
            expect.objectContaining({
                title: "¿Eliminar Familia Gómez?",
                message:
                    "El grupo dejará de aparecer para todos sus miembros. No se puede deshacer. Solo se puede eliminar si ya no tiene gastos, liquidaciones, préstamos ni deudas abiertas.",
                confirmLabel: "Eliminar grupo",
                destructive: true,
            }),
        );
        env.http.expectNone(`${GROUPS_URL}/${GROUP_ID}`);
    });

    it("con 204 avisa, saca el grupo de ActiveGroup (pasa al siguiente) y navega a /grupo", async () => {
        const env = await open();
        await flushActive(env.http, [group(), group({ id: OTHER_GROUP_ID, name: "Zeta" })]);
        TestBed.inject(ActiveGroup).select(GROUP_ID);
        buttonByText(env.el, "Eliminar grupo")?.click();
        await settle(env.fixture);
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(null, noContent);
        await settle(env.fixture);
        expect(toasts()).toContain("Grupo eliminado.");
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(OTHER_GROUP_ID);
        expect(env.router.url).toBe("/grupo");
    });

    it("si era el único grupo, el activo pasa a null", async () => {
        const env = await open();
        await flushActive(env.http, [group()]);
        buttonByText(env.el, "Eliminar grupo")?.click();
        await settle(env.fixture);
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(null, noContent);
        await settle(env.fixture);
        expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
    });

    it("un 409 avisa con las cuatro causas y la pantalla sigue", async () => {
        const env = await open();
        buttonByText(env.el, "Eliminar grupo")?.click();
        await settle(env.fixture);
        const { body, init } = failure(409);
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        await settle(env.fixture);
        expect(toasts()).toContain(
            "No se puede eliminar mientras el grupo tenga gastos, liquidaciones, préstamos activos o deudas abiertas. Resuélvelos y vuelve a intentarlo.",
        );
        expect(env.router.url).toBe(`/grupo/${GROUP_ID}`);
        expect(query(env.el, "h1").textContent.trim()).toBe("Familia Gómez");
    });

    it.each([403, 404])("un %i muestra «No encontramos este grupo»", async (status) => {
        const env = await open();
        buttonByText(env.el, "Eliminar grupo")?.click();
        await settle(env.fixture);
        const { body, init } = failure(status, "not_found");
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        await settle(env.fixture);
        expect(env.el.textContent).toContain("No encontramos este grupo");
    });

    it("un doble clic envía un solo DELETE", async () => {
        const env = await open();
        const button = buttonByText(env.el, "Eliminar grupo");
        button?.click();
        button?.click();
        await settle(env.fixture);
        expect(env.confirm).toHaveBeenCalledTimes(1);
        const requests = env.http.match(`${GROUPS_URL}/${GROUP_ID}`);
        expect(requests).toHaveLength(1);
        requests[0]?.flush(null, noContent);
    });
});

describe("GroupDetailPageComponent: abandonar", () => {
    it("el diálogo lleva el título y el texto exactos y 204 avisa, saca el grupo y navega", async () => {
        const env = await open({ me: LUIS_ID });
        await flushActive(env.http, [group()]);
        buttonByText(env.el, "Abandonar grupo")?.click();
        await settle(env.fixture);
        expect(env.confirm).toHaveBeenCalledWith(
            expect.objectContaining({
                title: "¿Abandonar Familia Gómez?",
                message:
                    "Dejarás de ver este grupo. Solo puedes salir si no tienes gastos, liquidaciones, préstamos ni deudas abiertas en él.",
                confirmLabel: "Abandonar grupo",
            }),
        );
        const request = env.http.expectOne(`${MEMBERS_URL}/${LUIS_ID}`);
        expect(request.request.method).toBe("DELETE");
        request.flush(null, noContent);
        await settle(env.fixture);
        expect(toasts()).toContain("Saliste del grupo.");
        expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
        expect(env.router.url).toBe("/grupo");
    });

    it("un 409 avisa con el texto de salida y la pantalla sigue", async () => {
        const env = await open({ me: REA_ID });
        buttonByText(env.el, "Abandonar grupo")?.click();
        await settle(env.fixture);
        const { body, init } = failure(409);
        env.http.expectOne(`${MEMBERS_URL}/${REA_ID}`).flush(body, init);
        await settle(env.fixture);
        env.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(env.fixture);
        expect(toasts()).toContain(
            "No puedes salir: no hay otro administrador del hogar que pueda gestionarlo o todavía tienes gastos, liquidaciones, préstamos o deudas abiertas en el grupo.",
        );
        expect(env.router.url).toBe(`/grupo/${GROUP_ID}`);
    });

    it("el único administrador ve la ayuda y no el botón", async () => {
        const env = await open();
        expect(buttonByText(env.el, "Abandonar grupo")).toBeUndefined();
        expect(query(env.el, "[data-testid='last-admin-help']").textContent).toContain(
            "Nombra a otro administrador del hogar antes de salir, o elimina el grupo.",
        );
    });

    it("con dos administradores sí puede abandonar", async () => {
        const env = await open({ members: [member(ANA_ID, "GROUP_ADMIN"), member(LUIS_ID, "GROUP_ADMIN")] });
        expect(buttonByText(env.el, "Abandonar grupo")).toBeDefined();
        expect(env.el.querySelector("[data-testid='last-admin-help']")).toBeNull();
    });

    it("un doble clic abre un solo diálogo y envía un solo DELETE", async () => {
        const env = await open({ me: LUIS_ID });
        const button = buttonByText(env.el, "Abandonar grupo");
        button?.click();
        button?.click();
        await settle(env.fixture);
        expect(env.confirm).toHaveBeenCalledTimes(1);
        env.http.match(`${MEMBERS_URL}/${LUIS_ID}`)[0]?.flush(null, noContent);
    });
});

describe("GroupDetailPageComponent: cambiar de rol", () => {
    it("elegir «Lector» envía { role: READER }, deshabilita mientras vuela y avisa al terminar", async () => {
        const env = await open();
        await choose(env, "Luis", "READER");
        const request = env.http.expectOne(`${MEMBERS_URL}/${LUIS_ID}`);
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual({ role: "READER" });
        expect((query(row(env, "Luis"), "select") as HTMLSelectElement).disabled).toBe(true);
        request.flush(member(LUIS_ID, "READER"));
        await settle(env.fixture);
        const select = query(row(env, "Luis"), "select") as HTMLSelectElement;
        expect(select.disabled).toBe(false);
        expect(select.value).toBe("READER");
        expect(toasts()).toContain("Ahora Luis es Lector.");
    });

    it("un 409 revierte el selector, avisa y refresca la lista", async () => {
        const env = await open({ members: [member(ANA_ID, "GROUP_ADMIN"), member(LUIS_ID, "GROUP_ADMIN")] });
        await choose(env, "Luis", "MEMBER");
        const { body, init } = failure(409);
        env.http.expectOne(`${MEMBERS_URL}/${LUIS_ID}`).flush(body, init);
        await settle(env.fixture);
        expect((query(row(env, "Luis"), "select") as HTMLSelectElement).value).toBe("GROUP_ADMIN");
        expect(toasts()).toContain(
            "No se pudo cambiar el rol: el hogar necesita otro administrador que pueda gestionarlo.",
        );
        env.http.expectOne(MEMBERS_URL).flush({ data: trio() });
    });

    it("un 404 revierte, avisa que ya no es miembro y refresca", async () => {
        const env = await open();
        await choose(env, "Luis", "READER");
        const { body, init } = failure(404, "not_found");
        env.http.expectOne(`${MEMBERS_URL}/${LUIS_ID}`).flush(body, init);
        await settle(env.fixture);
        expect((query(row(env, "Luis"), "select") as HTMLSelectElement).value).toBe("MEMBER");
        expect(toasts()).toContain("Esa persona ya no es miembro.");
        env.http.expectOne(MEMBERS_URL).flush({ data: [member(ANA_ID, "GROUP_ADMIN")] });
        await settle(env.fixture);
        expect(rowNames(env)).toEqual(["Ana"]);
    });

    it("un 403 revierte y avisa que solo el administrador puede cambiar roles", async () => {
        const env = await open();
        await choose(env, "Luis", "READER");
        const { body, init } = failure(403, "forbidden");
        env.http.expectOne(`${MEMBERS_URL}/${LUIS_ID}`).flush(body, init);
        await settle(env.fixture);
        expect(toasts()).toContain("Solo el administrador del hogar puede cambiar roles.");
    });

    it("con un solo administrador su selector solo ofrece «Administrador» y muestra la ayuda", async () => {
        const env = await open();
        const own = row(env, "Ana");
        expect([...own.querySelectorAll("option")].map((o) => o.textContent.trim())).toEqual([
            "Administrador del hogar",
        ]);
        expect(own.textContent).toContain("Nombra a otro administrador del hogar antes de cambiar este rol.");
        const other = row(env, "Luis");
        expect([...other.querySelectorAll("option")].map((o) => o.textContent.trim())).toEqual([
            "Administrador del hogar",
            "Miembro",
            "Lector",
        ]);
    });

    it("con dos administradores uno puede degradarse a sí mismo", async () => {
        const env = await open({ members: [member(ANA_ID, "GROUP_ADMIN"), member(LUIS_ID, "GROUP_ADMIN")] });
        const own = row(env, "Ana");
        expect([...own.querySelectorAll("option")].map((o) => o.textContent.trim())).toEqual([
            "Administrador del hogar",
            "Miembro",
            "Lector",
        ]);
        expect(own.textContent).not.toContain("Nombra a otro administrador");
    });
});

describe("GroupDetailPageComponent: quitar miembros", () => {
    it("el diálogo lleva el título y el texto exactos con el nombre y cancelar no envía nada", async () => {
        const env = await open();
        env.confirm.mockResolvedValueOnce(false);
        (query(env.el, "button[aria-label='Quitar a Luis']") as HTMLButtonElement).click();
        await settle(env.fixture);
        expect(env.confirm).toHaveBeenCalledWith(
            expect.objectContaining({
                title: "¿Quitar a Luis?",
                message:
                    "Dejará de ver este grupo. Solo se puede quitar si no tiene gastos, liquidaciones, préstamos ni deudas abiertas en él.",
                destructive: true,
            }),
        );
        env.http.expectNone(`${MEMBERS_URL}/${LUIS_ID}`);
    });

    it("con 204 saca la fila con animación, avisa y actualiza el conteo", async () => {
        const env = await open();
        (query(env.el, "button[aria-label='Quitar a Luis']") as HTMLButtonElement).click();
        await settle(env.fixture);
        const request = env.http.expectOne(`${MEMBERS_URL}/${LUIS_ID}`);
        expect(request.request.method).toBe("DELETE");
        request.flush(null, noContent);
        await settle(env.fixture);
        expect(toasts()).toContain("Luis salió del grupo.");
        expect(env.el.textContent).toContain("2 miembros");
        const live = [...env.el.querySelectorAll("zx-member-row article")].filter(
            (a) => !a.closest("li")?.classList.contains("zx-item-out"),
        );
        expect(live.map((a) => a.getAttribute("aria-label"))).toEqual(["Ana", "Rea"]);
    });

    it("un 409 avisa con las dos causas posibles y refresca la lista", async () => {
        const env = await open();
        (query(env.el, "button[aria-label='Quitar a Luis']") as HTMLButtonElement).click();
        await settle(env.fixture);
        const { body, init } = failure(409);
        env.http.expectOne(`${MEMBERS_URL}/${LUIS_ID}`).flush(body, init);
        await settle(env.fixture);
        expect(toasts()).toContain(
            "No se pudo quitar a Luis: no hay otro administrador del hogar que pueda gestionarlo o todavía tiene gastos, liquidaciones, préstamos o deudas abiertas en el grupo.",
        );
        env.http.expectOne(MEMBERS_URL).flush({ data: trio() });
    });

    it("un 404 avisa que ya no es miembro y refresca", async () => {
        const env = await open();
        (query(env.el, "button[aria-label='Quitar a Luis']") as HTMLButtonElement).click();
        await settle(env.fixture);
        const { body, init } = failure(404, "not_found");
        env.http.expectOne(`${MEMBERS_URL}/${LUIS_ID}`).flush(body, init);
        await settle(env.fixture);
        expect(toasts()).toContain("Esa persona ya no es miembro.");
        env.http.expectOne(MEMBERS_URL).flush({ data: trio() });
    });

    it("el único administrador no tiene «Quitar»", async () => {
        const env = await open();
        expect(env.el.querySelector("button[aria-label='Quitar a Ana Gómez']")).toBeNull();
    });

    it("nadie ve «Quitar» en su fila propia aunque haya dos administradores", async () => {
        const env = await open({ members: [member(ANA_ID, "GROUP_ADMIN"), member(LUIS_ID, "GROUP_ADMIN")] });
        expect(env.el.querySelector("button[aria-label='Quitar a Ana Gómez']")).toBeNull();
        expect(env.el.querySelector("button[aria-label='Quitar a Luis']")).not.toBeNull();
    });

    it("el administrador del sistema que administra el hogar quita como cualquier administrador del hogar", async () => {
        const env = await open({
            role: "SYSTEM_ADMIN",
            members: [member(ANA_ID, "GROUP_ADMIN"), member(LUIS_ID, "GROUP_ADMIN")],
        });
        expect([...env.el.querySelectorAll("zx-member-row button")].map((b) => b.getAttribute("aria-label"))).toEqual([
            "Quitar a Luis",
        ]);
    });
});

describe("GroupDetailPageComponent: enlaces a las secciones del grupo", () => {
    const EXPECTED: [string, string, string][] = [
        ["view-expenses", "Ver gastos del grupo", "/gastos-grupo"],
        ["view-balances", "Ver balances y plan", "/balances"],
        ["view-debts", "Ver deudas del hogar", "/deudas"],
        ["view-loans", "Ver préstamos", `/prestamos?hogar=${GROUP_ID}`],
        ["view-investments", "Ver inversiones", `/inversiones?hogar=${GROUP_ID}`],
        ["view-budgets", "Ver presupuestos", "/presupuestos"],
        ["view-lists", "Ver listas compartidas", "/listas"],
        ["view-activity", "Ver actividad", "/actividad"],
        ["view-reports", "Ver reportes", "/reportes-hogar"],
    ];
    const pills = (env: Env) => [...env.el.querySelectorAll("a[data-testid^='view-']")];

    it("escritorio: los nueve enlaces van en la fila de metadatos, en orden, con sus textos, destinos y iconos de 16 px", async () => {
        const env = await open();
        expect(
            pills(env).map((a) => [a.getAttribute("data-testid"), spacedText(a).trim(), a.getAttribute("href")]),
        ).toEqual(EXPECTED);
        const meta = query(env.el, "[data-testid='group-meta']");
        for (const a of pills(env)) {
            expect(meta.contains(a)).toBe(true);
            expect(
                a.querySelector(".material-symbols-outlined")?.className,
                a.getAttribute("data-testid") ?? "",
            ).toContain("text-[16px]");
            expect(a.classList.contains("min-h-9")).toBe(true);
            expect(a.classList.contains("px-gutter-sm")).toBe(true);
            expect(a.classList.contains("rounded-full")).toBe(true);
        }
        expect(env.el.querySelector("section[aria-label='Secciones del grupo']")).toBeNull();
    });

    it("escritorio: la fila de metadatos va dentro de la tarjeta con border-t y pt-gutter-sm, en el orden del mockup", async () => {
        const env = await open();
        await flushActive(env.http, [group()]);
        await settle(env.fixture);
        const meta = query(env.el, "[data-testid='group-meta']");
        expect(query(env.el, "[data-testid='group-header']").contains(meta)).toBe(true);
        for (const name of ["flex", "flex-wrap", "items-center", "gap-gutter-sm", "border-t", "pt-gutter-sm"]) {
            expect(meta.classList.contains(name), name).toBe(true);
        }
        const text = meta.textContent.replace(/\s+/g, " ");
        const order = [
            "3 miembros",
            "Activo",
            "Ver gastos del grupo",
            "Ver reportes",
            "Administrador del hogar",
            "Creado el",
        ].map((part) => text.indexOf(part));
        expect(order.every((index) => index >= 0)).toBe(true);
        expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    it("móvil: una sección «Secciones del grupo» con desplazamiento horizontal y chips de 44 px, fuera de la tarjeta", async () => {
        const env = await open({ phone: true });
        const section = query(env.el, "section[aria-label='Secciones del grupo']");
        for (const name of ["flex", "items-center", "gap-gutter-sm", "overflow-x-auto", "pb-1"]) {
            expect(section.classList.contains(name), name).toBe(true);
        }
        expect(query(env.el, "[data-testid='group-header']").contains(section)).toBe(false);
        const chips = [...section.querySelectorAll("a")];
        expect(chips.map((a) => [a.getAttribute("data-testid"), spacedText(a).trim(), a.getAttribute("href")])).toEqual(
            EXPECTED,
        );
        for (const chip of chips) {
            for (const name of ["min-h-11", "px-gutter-md", "shrink-0"]) {
                expect(chip.classList.contains(name), name).toBe(true);
            }
        }
        expect(pills(env)).toHaveLength(9);
        expect(env.el.querySelector("[data-testid='group-meta']")).toBeNull();
        expect(query(env.el, "section[aria-labelledby='group-members']")).toBeDefined();
    });

    it("sin el rol de administrador los nueve enlaces siguen visibles (son de lectura)", async () => {
        const env = await open({ me: REA_ID, members: trio() });
        expect(pills(env)).toHaveLength(9);
    });

    it.each(EXPECTED.map(([testId]) => testId))(
        "%s activa este hogar si había otro y avisa «Hogar activo: Familia Gómez»",
        async (testId) => {
            const env = await open();
            await flushActive(env.http, [group({ id: OTHER_GROUP_ID, name: "Alfa" }), group()]);
            await settle(env.fixture);
            const active = TestBed.inject(ActiveGroup);
            expect(active.activeId()).toBe(OTHER_GROUP_ID);
            query(env.el, `a[data-testid='${testId}']`).click();
            await settle(env.fixture);
            expect(active.activeId()).toBe(GROUP_ID);
            expect(toasts()).toEqual(["Hogar activo: Familia Gómez"]);
        },
    );

    it("con este hogar ya activo los enlaces solo navegan: sin selección ni aviso", async () => {
        const env = await open();
        await flushActive(env.http, [group()]);
        await settle(env.fixture);
        const select = vi.spyOn(TestBed.inject(ActiveGroup), "select");
        query(env.el, "a[data-testid='view-loans']").click();
        await settle(env.fixture);
        expect(select).not.toHaveBeenCalled();
        expect(toasts()).toEqual([]);
        expect(env.router.url).toBe(`/prestamos?hogar=${GROUP_ID}`);
    });
});

describe("GroupDetailPageComponent: refresco por el modal", () => {
    it("group-saved del grupo abierto recarga el grupo y los miembros sin vaciar la vista", async () => {
        const env = await open();
        TestBed.inject(ModalOutcome).emit({ type: "group-saved", id: GROUP_ID });
        await settle(env.fixture);
        expect(query(env.el, "[data-testid='group-header'] h1").textContent.trim()).toBe("Familia Gómez");
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group({ name: "Hogar renombrado" }));
        env.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(env.fixture);
        expect(query(env.el, "[data-testid='group-header'] h1").textContent.trim()).toBe("Hogar renombrado");
    });

    it("invitation-saved recarga solo las invitaciones pendientes", async () => {
        const env = await open();
        const url = `${GROUPS_URL}/${GROUP_ID}/invitaciones`;
        env.http.expectOne(url).flush({ data: [] });
        TestBed.inject(ModalOutcome).emit({ type: "invitation-saved", id: GROUP_ID });
        await settle(env.fixture);
        env.http.expectOne(url).flush({ data: [] });
        env.http.expectNone(MEMBERS_URL);
        env.http.expectNone(`${GROUPS_URL}/${GROUP_ID}`);
    });

    it("un evento de otro grupo no recarga nada", async () => {
        const env = await open();
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}/invitaciones`);
        TestBed.inject(ModalOutcome).emit({ type: "invitation-saved", id: OTHER_GROUP_ID });
        TestBed.inject(ModalOutcome).emit({ type: "group-saved", id: OTHER_GROUP_ID });
        await settle(env.fixture);
        env.http.expectNone(`${GROUPS_URL}/${GROUP_ID}/invitaciones`);
        env.http.expectNone(MEMBERS_URL);
        env.http.expectNone(`${GROUPS_URL}/${GROUP_ID}`);
    });

    it.each([
        ["MEMBER", LUIS_ID],
        ["READER", REA_ID],
    ] as const)("quien no gestiona (%s) no ve «Invitar» ni consulta invitaciones", async (role, me) => {
        const env = await open({ role, me });
        expect(env.el.querySelector("[data-testid='invite-member']")).toBeNull();
        expect(env.el.querySelector("zx-pending-invitations")).toBeNull();
        env.http.expectNone(`${GROUPS_URL}/${GROUP_ID}/invitaciones`);
    });

    it("la cuenta Lectora abandona el grupo y recibe «Saliste del grupo.»", async () => {
        const env = await open({ role: "READER", me: REA_ID });
        buttonByText(env.el, "Abandonar grupo")?.click();
        await settle(env.fixture);
        env.http.expectOne(`${MEMBERS_URL}/${REA_ID}`).flush(null, noContent);
        await settle(env.fixture);
        expect(toasts()).toContain("Saliste del grupo.");
    });
});

describe("GroupDetailPageComponent: sección de categorías", () => {
    const section = (env: Env) => env.el.querySelector("zx-group-categories");
    const original = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView");
    let scrolls: [Element, unknown][] = [];

    beforeEach(() => {
        scrolls = [];
        Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
            scrolls.push([this, options]);
        };
    });

    afterEach(() => {
        if (original === undefined) {
            Reflect.deleteProperty(Element.prototype, "scrollIntoView");
        } else {
            Object.defineProperty(Element.prototype, "scrollIntoView", original);
        }
    });

    it.each(["MEMBER", "READER", "SYSTEM_ADMIN"] as const)(
        "va después de «Miembros» para el rol %s y no hay pill «Ver categorías»",
        async (role) => {
            const env = await open({ role });
            const members = query(env.el, "section[aria-labelledby='group-members']");
            const invitations = env.el.querySelector("zx-pending-invitations");
            // Quien gestiona tiene las invitaciones pendientes entre los miembros y las categorías.
            expect(members.nextElementSibling).toBe(invitations ?? section(env));
            expect((invitations ?? members).nextElementSibling).toBe(section(env));
            expect(env.el.textContent).not.toContain("Ver categorías");
            expect(scrolls).toEqual([]);
        },
    );

    it("no se muestra mientras el grupo carga ni si el grupo no existe", async () => {
        const env = await setup();
        env.fixture.detectChanges();
        expect(section(env)).toBeNull();
        const gone = failure(404, "not_found");
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(gone.body, gone.init);
        env.http.expectOne(MEMBERS_URL).flush(gone.body, gone.init);
        await settle(env.fixture);
        expect(section(env)).toBeNull();
        env.http.expectNone((r) => r.url.endsWith("/categorias"));
    });

    const CATEGORIES = categoryList([]);
    const categoriesRequest = (env: Env) => env.http.expectOne((r) => r.url.endsWith("/categorias"));

    async function arrive(env: Env, first: "members" | "categories"): Promise<void> {
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group());
        await settle(env.fixture);
        const members = env.http.expectOne(MEMBERS_URL);
        const categories = categoriesRequest(env);
        const steps = [
            () => {
                members.flush({ data: trio() });
            },
            () => {
                categories.flush(CATEGORIES);
            },
        ];
        if (first === "categories") {
            steps.reverse();
        }
        steps[0]?.();
        await settle(env.fixture);
        expect(scrolls).toEqual([]);
        steps[1]?.();
        await settle(env.fixture);
    }

    it.each(["members", "categories"] as const)(
        "con el fragmento desplaza una sola vez, cuando han resuelto los dos (primero %s)",
        async (first) => {
            const env = await setup({ fragment: "categorias" });
            await arrive(env, first);
            expect(scrolls).toEqual([[query(env.el, "#categorias"), { behavior: "smooth" }]]);
        },
    );

    it("si miembros o categorías fallan, desplaza igualmente", async () => {
        const env = await setup({ fragment: "categorias" });
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group());
        await settle(env.fixture);
        const down = failure(500, "internal_server_error");
        env.http.expectOne(MEMBERS_URL).flush(down.body, down.init);
        categoriesRequest(env).flush(down.body, down.init);
        await settle(env.fixture);
        expect(scrolls).toHaveLength(1);
    });

    it("si la persona ya se desplazó no le mueve la vista", async () => {
        vi.stubGlobal("scrollY", 120);
        const env = await setup({ fragment: "categorias" });
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group());
        await settle(env.fixture);
        env.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        categoriesRequest(env).flush(CATEGORIES);
        await settle(env.fixture);
        expect(scrolls).toEqual([]);
        vi.unstubAllGlobals();
    });

    it("con movimiento reducido el desplazamiento no se anima", async () => {
        vi.stubGlobal("matchMedia", () => ({
            matches: true,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            addListener: vi.fn(),
            removeListener: vi.fn(),
        }));
        const env = await setup({ fragment: "categorias" });
        await arrive(env, "members");
        expect(scrolls.map(([, options]) => options)).toEqual([{ behavior: "auto" }]);
        vi.unstubAllGlobals();
    });

    it.each([
        ["administra el hogar", "MEMBER" as const, ANA_ID, true],
        ["es miembro sin administrar", "MEMBER" as const, LUIS_ID, false],
        ["es Lectora del hogar", "MEMBER" as const, REA_ID, false],
        ["tiene cuenta Lectora aunque administre", "READER" as const, ANA_ID, false],
        ["es administración del sistema sin administrar el hogar", "SYSTEM_ADMIN" as const, LUIS_ID, false],
    ])("quien %s: acciones de categorías según sus permisos (F69 R3)", async (_label, role, me, writes) => {
        const env = await open({ role, me });
        categoriesRequest(env).flush(categoryList());
        await settle(env.fixture);
        const found = section(env);
        expect(found?.querySelector("[data-testid='new-category']") !== null).toBe(writes);
        expect(found?.querySelectorAll("[data-testid='rename']")).toHaveLength(writes ? 7 : 0);
        const note = env.el.querySelector("[data-testid='admin-note']");
        expect(
            note?.textContent.includes("Solo quien administra el hogar puede cambiar las categorías.") ?? false,
        ).toBe(!writes);
        expect(env.el.textContent).not.toContain("comunes a todos los hogares");
        expect(env.el.textContent).not.toContain("administración del sistema");
    });
});
