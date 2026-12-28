import { BreakpointObserver } from "@angular/cdk/layout";
import { TestBed } from "@angular/core/testing";
import { of } from "rxjs";
import { ANA_ID, GROUP_ID, LUIS_ID, member, REA_ID, trio } from "@app/core/groups/group-fixtures";
import type { Member } from "@app/core/groups";
import { query, spacedText } from "@app/testing/dom";
import { baseProviders, resetBody, testAuth } from "./groups-testing";
import { MemberRowComponent } from "./member-row.component";

interface Options {
    who?: Member;
    members?: Member[];
    canManage?: boolean;
    isSelf?: boolean;
    phone?: boolean;
}

function setup(options: Options = {}) {
    const members = options.members ?? trio();
    TestBed.configureTestingModule({
        providers: [
            ...baseProviders(testAuth("MEMBER", ANA_ID, "Ana Gómez"), vi.fn()),
            ...(options.phone === true
                ? [{ provide: BreakpointObserver, useValue: { observe: () => of({ matches: true, breakpoints: {} }) } }]
                : []),
        ],
    });
    const fixture = TestBed.createComponent(MemberRowComponent);
    fixture.componentRef.setInput("groupId", GROUP_ID);
    fixture.componentRef.setInput("member", options.who ?? members[0]);
    fixture.componentRef.setInput("members", members);
    fixture.componentRef.setInput("canManage", options.canManage ?? true);
    fixture.componentRef.setInput("isSelf", options.isSelf ?? false);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, article: query(el, "article") };
}

const has = (element: Element, names: string[]) => names.every((name) => element.classList.contains(name));

afterEach(resetBody);

describe("MemberRowComponent: cuenta eliminada", () => {
    const erased = member(LUIS_ID, "MEMBER", { name: "Usuario eliminado", email: null, deleted: true });

    it.each([false, true])("sin correo ni selector de rol y con «Quitar» (teléfono: %s)", (phone) => {
        const { article } = setup({ who: erased, members: [...trio().slice(0, 1), erased], phone });
        expect(article.getAttribute("aria-label")).toBe("Usuario eliminado");
        expect(article.textContent).not.toContain("null");
        expect(article.textContent).not.toContain("@");
        expect(article.querySelector("select")).toBeNull();
        expect(spacedText(query(article, "zx-group-chip"))).toContain("Miembro");
        expect(article.querySelector("button")?.textContent.trim()).toBe("Quitar");
    });

    it("sin permiso de gestión solo queda la etiqueta de rol", () => {
        const { article } = setup({ who: erased, canManage: false });
        expect(article.querySelector("button")).toBeNull();
        expect(article.textContent).not.toContain("null");
    });
});

describe("MemberRowComponent: escritorio", () => {
    it("la tarjeta calca el mockup: article con borde, p-md y sm:p-lg, columna que pasa a fila", () => {
        const { article } = setup({ who: member(LUIS_ID, "MEMBER") });
        expect(
            has(article, [
                "flex",
                "flex-col",
                "gap-gutter-md",
                "rounded-lg",
                "border",
                "border-outline-variant",
                "bg-surface",
                "p-gutter-md",
                "sm:p-gutter-lg",
                "sm:flex-row",
                "sm:items-center",
                "sm:justify-between",
            ]),
        ).toBe(true);
        expect(article.getAttribute("aria-label")).toBe("Luis");
    });

    it("pinta nombre real con avatar de iniciales, el correo debajo y «Desde»", () => {
        const { article } = setup({ who: member(LUIS_ID, "MEMBER") });
        expect(query(article, "zx-avatar").textContent.trim()).toBe("L");
        expect(article.querySelector("[data-testid='member-neutral-avatar']")).toBeNull();
        const name = query(article, "span.text-title-md");
        expect(name.textContent.trim()).toBe("Luis");
        expect(has(name, ["font-label", "text-on-surface", "[overflow-wrap:anywhere]"])).toBe(true);
        expect(name.classList.contains("font-mono")).toBe(false);
        const email = query(article, "span.text-label-md");
        expect(email.textContent.trim()).toBe("luis@example.com");
        expect(has(email, ["zx-content-in", "font-label", "text-on-surface-variant", "[overflow-wrap:anywhere]"])).toBe(
            true,
        );
        expect(name.parentElement?.nextElementSibling).toBe(email);
        expect(article.textContent).toMatch(/Desde 10 dic\.? 2026/);
        expect(article.querySelector("zx-group-chip")).toBeNull();
    });

    it.each(["GROUP_ADMIN", "MEMBER", "READER"] as const)("el correo se ve sin permiso de gestión (rol %s)", (role) => {
        const { article } = setup({ who: member(LUIS_ID, role), canManage: false });
        expect(article.textContent).toContain("luis@example.com");
    });

    it("la persona de la sesión: avatar de iniciales, nombre sin monoespaciada y la insignia «Tú»", () => {
        const { article } = setup({ isSelf: true });
        const avatar = query(article, "zx-avatar");
        expect(avatar.textContent.trim()).toBe("A");
        expect(has(avatar, ["w-11", "h-11", "bg-primary", "text-on-primary"])).toBe(true);
        const name = query(article, "span.text-title-md");
        expect(name.textContent.trim()).toBe("Ana");
        expect(name.classList.contains("font-mono")).toBe(false);
        const you = query(article, "zx-group-chip");
        expect(spacedText(you)).toBe("Tú");
        expect(has(you, ["bg-success-container", "text-on-success-container", "px-gutter-sm", "py-gutter-xs"])).toBe(
            true,
        );
    });

    it("el único administrador: selector min-w-52 con una sola opción, nota bajo el selector y sin «Quitar»", () => {
        const { article } = setup({ isSelf: true });
        const select = query(article, "select") as HTMLSelectElement;
        expect(select.getAttribute("aria-label")).toBe("Rol de Ana");
        expect(
            has(select, [
                "min-h-11",
                "rounded",
                "border",
                "border-outline-variant",
                "bg-surface-container-low",
                "px-gutter-md",
                "font-body",
                "text-body-md",
            ]),
        ).toBe(true);
        expect(select.parentElement?.classList.contains("min-w-52")).toBe(true);
        expect([...select.options].map((option) => option.textContent.trim())).toEqual(["Administrador del hogar"]);
        expect(select.value).toBe("GROUP_ADMIN");
        const note = query(article, "span.text-label-sm");
        expect(note.textContent.trim()).toBe("Nombra a otro administrador del hogar antes de cambiar este rol.");
        expect(note.parentElement?.classList.contains("sm:items-end")).toBe(true);
        expect(article.querySelector("button")).toBeNull();
    });

    it("otro miembro: selector min-w-44 con las tres opciones y «Quitar» de texto con el nombre accesible", () => {
        const { article } = setup({ who: member(LUIS_ID, "MEMBER") });
        const select = query(article, "select") as HTMLSelectElement;
        expect(select.parentElement?.classList.contains("min-w-44")).toBe(true);
        expect([...select.options].map((option) => option.textContent.trim())).toEqual([
            "Administrador del hogar",
            "Miembro",
            "Lector",
        ]);
        expect(select.value).toBe("MEMBER");
        const remove = query(article, "button");
        expect(remove.textContent.trim()).toBe("Quitar");
        expect(remove.getAttribute("aria-label")).toBe("Quitar a Luis");
        expect(
            has(remove, ["min-h-11", "px-gutter-sm", "font-label", "text-label-lg", "text-error", "hover:underline"]),
        ).toBe(true);
        expect(article.querySelector("span.text-label-sm")).toBeNull();
    });

    it("sin permiso de gestión no hay selector ni «Quitar»: solo la insignia del rol", () => {
        const { article } = setup({ who: member(REA_ID, "READER"), canManage: false });
        expect(article.querySelector("select")).toBeNull();
        expect(article.querySelector("button")).toBeNull();
        expect(spacedText(query(article, "zx-group-chip"))).toBe("Lector");
    });
});

describe("MemberRowComponent: móvil", () => {
    it("la tarjeta es una columna p-md sin las variantes sm: y el nombre usa font-title", () => {
        const { article } = setup({ who: member(LUIS_ID, "MEMBER"), phone: true });
        expect(has(article, ["flex", "flex-col", "gap-gutter-md", "rounded-lg", "bg-surface", "p-gutter-md"])).toBe(
            true,
        );
        expect(article.classList.contains("sm:p-gutter-lg")).toBe(false);
        expect(article.classList.contains("sm:flex-row")).toBe(false);
        const name = query(article, "span.text-title-md");
        expect(name.classList.contains("font-title")).toBe(true);
        expect(article.textContent).toContain("luis@example.com");
        expect(name.classList.contains("font-label")).toBe(false);
        expect(name.classList.contains("[overflow-wrap:anywhere]")).toBe(true);
    });

    it("otro miembro: selector flex-1 y «Quitar» como píldora con borde en la misma fila", () => {
        const { article } = setup({ who: member(LUIS_ID, "MEMBER"), phone: true });
        const select = query(article, "select");
        expect(select.parentElement?.classList.contains("flex-1")).toBe(true);
        expect(select.parentElement?.classList.contains("min-w-44")).toBe(false);
        const remove = query(article, "button");
        expect(
            has(remove, [
                "min-h-11",
                "px-gutter-md",
                "rounded-full",
                "border",
                "border-outline-variant",
                "shrink-0",
                "text-error",
            ]),
        ).toBe(true);
        expect(remove.parentElement?.classList.contains("gap-gutter-sm")).toBe(true);
        expect(remove.parentElement?.contains(select)).toBe(true);
    });

    it("el único administrador: selector de ancho completo con la nota debajo", () => {
        const { article } = setup({ isSelf: true, phone: true });
        const select = query(article, "select");
        expect(select.parentElement?.classList.contains("w-full")).toBe(true);
        expect(query(article, "span.text-label-sm").textContent.trim()).toBe(
            "Nombra a otro administrador del hogar antes de cambiar este rol.",
        );
        expect(article.querySelector("button")).toBeNull();
    });
});
