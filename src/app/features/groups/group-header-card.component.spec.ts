import { BreakpointObserver } from "@angular/cdk/layout";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { of } from "rxjs";
import { ActiveGroup, type GroupRole, type LeaveVerdict } from "@app/core/groups";
import { group, GROUP_ID } from "@app/core/groups/group-fixtures";
import { query, spacedText } from "@app/testing/dom";
import { GroupHeaderCardComponent } from "./group-header-card.component";

interface Options {
    phone?: boolean;
    manage?: boolean;
    leave?: LeaveVerdict;
    role?: GroupRole | null;
    active?: boolean;
    count?: number | null;
}

function setup(options: Options = {}) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "**", children: [] }]),
            { provide: ActiveGroup, useValue: { activeId: () => null, select: vi.fn() } },
            ...(options.phone === true
                ? [{ provide: BreakpointObserver, useValue: { observe: () => of({ matches: true, breakpoints: {} }) } }]
                : []),
        ],
    });
    const fixture = TestBed.createComponent(GroupHeaderCardComponent);
    const ref = fixture.componentRef;
    ref.setInput("group", group());
    ref.setInput("memberCount", options.count === undefined ? 4 : options.count);
    ref.setInput("isActive", options.active ?? true);
    ref.setInput("myRole", options.role === undefined ? "GROUP_ADMIN" : options.role);
    ref.setInput("manage", options.manage ?? true);
    ref.setInput("leave", options.leave ?? { allowed: false, reason: "last_admin" });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, card: query(el, "[data-testid='group-header']") };
}

const has = (element: Element, names: string[]) => names.every((name) => element.classList.contains(name));
const buttons = (card: HTMLElement) =>
    [...card.querySelectorAll("a[data-testid], button[data-testid]")]
        .filter((item) =>
            ["edit-group", "add-member", "remove-group", "leave-group"].includes(
                item.getAttribute("data-testid") ?? "",
            ),
        )
        .map((item) => spacedText(item));

afterEach(() => {
    document.body.replaceChildren();
});

describe("GroupHeaderCardComponent: escritorio", () => {
    it("la tarjeta calca el mockup: borde, rounded-lg, p-lg sm:p-xl y gap-md", () => {
        const { card } = setup();
        expect(
            has(card, [
                "flex",
                "flex-col",
                "gap-gutter-md",
                "rounded-lg",
                "border",
                "border-outline-variant",
                "bg-surface",
                "p-gutter-lg",
                "sm:p-gutter-xl",
            ]),
        ).toBe(true);
        expect(card.classList.contains("rounded-xl")).toBe(false);
    });

    it("kicker «Hogar · Grupo familiar» y h1 con el nombre; no hay h2 visible", () => {
        const { card } = setup();
        const kicker = query(card, "span.uppercase");
        expect(kicker.textContent.trim()).toBe("Hogar · Grupo familiar");
        expect(has(kicker, ["font-label", "text-label-md", "tracking-wider", "text-on-surface-variant"])).toBe(true);
        const title = query(card, "h1");
        expect(title.textContent.trim()).toBe("Familia Gómez");
        expect(has(title, ["font-headline", "text-headline-lg", "text-on-surface", "text-balance"])).toBe(true);
        expect(card.querySelector("h2")).toBeNull();
    });

    it("las tres acciones del administrador, en orden, con los estilos del mockup y 44 px", () => {
        const { card } = setup();
        expect(buttons(card)).toEqual(["Editar", "Agregar miembro", "Eliminar grupo"]);
        const edit = query(card, "[data-testid='edit-group']");
        expect(edit.getAttribute("href")).toBe(`/(modal:grupo/${GROUP_ID}/editar)`);
        expect(
            has(edit, [
                "min-h-11",
                "px-gutter-md",
                "rounded-full",
                "border",
                "bg-surface",
                "text-on-surface",
                "text-label-lg",
            ]),
        ).toBe(true);
        expect(edit.textContent).toContain("edit");
        const add = query(card, "[data-testid='add-member']");
        expect(add.getAttribute("href")).toBe(`/(modal:grupo/${GROUP_ID}/miembros/nuevo)`);
        expect(has(add, ["bg-primary", "text-on-primary", "rounded-full", "min-h-11"])).toBe(true);
        expect(add.textContent).toContain("person_add");
        const remove = query(card, "[data-testid='remove-group']");
        expect(has(remove, ["text-error", "border", "bg-surface", "rounded-full", "min-h-11"])).toBe(true);
        expect(remove.textContent).toContain("delete");
        expect(remove.parentElement?.className).toContain("gap-gutter-sm");
    });

    it("«Eliminar grupo» y «Abandonar grupo» avisan al padre con su evento", () => {
        const { fixture, card } = setup({ leave: { allowed: true } });
        const events: string[] = [];
        fixture.componentInstance.remove.subscribe(() => events.push("remove"));
        fixture.componentInstance.leaveGroup.subscribe(() => events.push("leave"));
        query(card, "[data-testid='remove-group']").click();
        query(card, "[data-testid='leave-group']").click();
        expect(events).toEqual(["remove", "leave"]);
    });

    it("sin permiso de gestión solo queda «Abandonar grupo» si se puede", () => {
        const { card } = setup({ manage: false, leave: { allowed: true }, role: "MEMBER" });
        expect(buttons(card)).toEqual(["Abandonar grupo"]);
    });

    it("sin permiso de gestión ni de salida no queda ningún botón de acción", () => {
        const { card } = setup({ manage: false, leave: { allowed: false, reason: "not_member" }, role: null });
        expect(buttons(card)).toEqual([]);
        expect(card.querySelector("button, a[data-testid='edit-group']")).toBeNull();
    });

    it("la fila de metadatos: border-t pt-sm, «4 miembros», «Activo», los nueve enlaces, la insignia de rol y «Creado el …»", () => {
        const { card } = setup();
        const meta = query(card, "[data-testid='group-meta']");
        expect(
            has(meta, [
                "flex",
                "flex-wrap",
                "items-center",
                "gap-gutter-sm",
                "border-t",
                "border-outline-variant",
                "pt-gutter-sm",
            ]),
        ).toBe(true);
        const count = query(meta, "[data-testid='member-count']");
        expect(count.textContent.trim()).toBe("4 miembros");
        expect(has(count, ["font-body", "text-body-md", "tabular-nums"])).toBe(true);
        expect(count.getAttribute("aria-live")).toBe("polite");
        const children = [...meta.children].map((child) => child.tagName.toLowerCase());
        expect(children[0]).toBe("span");
        expect(children[1]).toBe("zx-group-chip");
        expect(spacedText(meta.children[1] as HTMLElement)).toBe("Activo");
        expect(meta.querySelectorAll("a[data-testid^='view-']")).toHaveLength(9);
        const role = query(meta, "[data-testid='my-role']");
        expect(spacedText(role)).toBe("Administrador del hogar");
        expect(role.textContent).toContain("bolt");
        expect(role.classList.contains("bg-primary-container")).toBe(true);
        const created = meta.lastElementChild as HTMLElement;
        expect(created.textContent).toMatch(/^Creado el 10 dic\.? 2026$/);
        expect(has(created, ["font-label", "text-label-md", "tabular-nums"])).toBe(true);
    });

    it("«Activo» y la insignia de rol solo aparecen cuando corresponden, y sin conteo no hay «miembros»", () => {
        const { card } = setup({ active: false, role: null, count: null });
        const meta = query(card, "[data-testid='group-meta']");
        expect(meta.textContent).not.toContain("Activo");
        expect(meta.querySelector("[data-testid='my-role']")).toBeNull();
        expect(meta.querySelector("[data-testid='member-count']")).toBeNull();
    });

    it("la nota del único administrador va como párrafo bajo la fila y solo con esa razón", () => {
        const { card } = setup();
        const note = query(card, "[data-testid='last-admin-help']");
        expect(note.tagName).toBe("P");
        expect(note.textContent.trim()).toBe(
            "Nombra a otro administrador del hogar antes de salir, o elimina el grupo.",
        );
        expect(note.classList.contains("border-t")).toBe(false);
    });

    it("con permiso para salir no hay nota del único administrador", () => {
        const { card } = setup({ leave: { allowed: true } });
        expect(card.querySelector("[data-testid='last-admin-help']")).toBeNull();
    });

    it("la tarjeta entra con la animación de elemento", () => {
        expect(setup().card.classList.contains("zx-item-in")).toBe(true);
    });
});

describe("GroupHeaderCardComponent: nombres largos", () => {
    it("el h1 de escritorio parte las palabras largas", () => {
        const { card } = setup();
        expect(query(card, "h1").classList.contains("[overflow-wrap:anywhere]")).toBe(true);
    });
});

describe("GroupHeaderCardComponent: móvil", () => {
    it("la tarjeta es p-md sin sm:p-xl y el título es un h2 visible con un h1 solo para lectores", () => {
        const { card } = setup({ phone: true });
        expect(has(card, ["p-gutter-md", "gap-gutter-md", "rounded-lg", "border", "bg-surface"])).toBe(true);
        expect(card.classList.contains("sm:p-gutter-xl")).toBe(false);
        expect(query(card, "h1").classList.contains("sr-only")).toBe(true);
        const title = query(card, "h2");
        expect(title.textContent.trim()).toBe("Familia Gómez");
        expect(
            has(title, ["font-headline", "text-display-lg-mobile", "text-balance", "[overflow-wrap:anywhere]"]),
        ).toBe(true);
        expect(title.getAttribute("aria-hidden")).toBe("true");
        expect(query(card, "span.uppercase").textContent.trim()).toBe("Hogar · Grupo familiar");
    });

    it("bajo el título: «4 miembros», «Activo» y el rol en una fila con pt-xs, y «Creado el …» debajo", () => {
        const { card } = setup({ phone: true });
        const row = query(card, "[data-testid='member-count']").closest("div");
        if (!row) {
            throw new Error("sin la fila de datos");
        }
        expect(has(row, ["flex", "flex-wrap", "items-center", "gap-gutter-xs", "pt-gutter-xs"])).toBe(true);
        expect([...row.children].map((child) => spacedText(child as HTMLElement))).toEqual([
            "4 miembros",
            "Activo",
            "Administrador del hogar",
        ]);
        expect(row.nextElementSibling?.textContent).toMatch(/^Creado el 10 dic\.? 2026$/);
    });

    it("las acciones van en una fila de 44 px y la nota lleva border-t pt-sm", () => {
        const { card } = setup({ phone: true });
        expect(buttons(card)).toEqual(["Editar", "Agregar miembro", "Eliminar grupo"]);
        for (const item of card.querySelectorAll("[data-testid='edit-group'], [data-testid='add-member']")) {
            expect(item.classList.contains("min-h-11")).toBe(true);
        }
        const note = query(card, "[data-testid='last-admin-help']");
        expect(has(note, ["border-t", "border-outline-variant", "pt-gutter-sm", "text-label-md"])).toBe(true);
    });

    it("los enlaces de sección salen de la tarjeta como «Secciones del grupo» con chips de 44 px", () => {
        const { el, card } = setup({ phone: true });
        const section = query(el, "section[aria-label='Secciones del grupo']");
        expect(card.contains(section)).toBe(false);
        expect(section.querySelectorAll("a")).toHaveLength(9);
        expect(card.querySelector("[data-testid='group-meta']")).toBeNull();
        expect(card.querySelector("a[data-testid^='view-']")).toBeNull();
        expect(section.parentElement?.previousElementSibling).toBe(card);
    });
});
