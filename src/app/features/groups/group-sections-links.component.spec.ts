import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { ActiveGroup } from "@app/core/groups";
import { ToastService } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { GroupSectionsLinksComponent, SECTION_LINKS } from "./group-sections-links.component";

const GROUP = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c21";

function setup(compact = false, initial: string | null = null) {
    let activeId = initial;
    const select = vi.fn((id: string) => {
        activeId = id;
    });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "**", children: [] }]),
            { provide: ActiveGroup, useValue: { activeId: () => activeId, select } },
        ],
    });
    const fixture = TestBed.createComponent(GroupSectionsLinksComponent);
    fixture.componentRef.setInput("groupId", GROUP);
    fixture.componentRef.setInput("groupName", "Familia Gómez");
    fixture.componentRef.setInput("compact", compact);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const toasts = () =>
        TestBed.inject(ToastService)
            .toasts()
            .map((toast) => toast.message);
    return { fixture, el, select, toasts, links: () => [...el.querySelectorAll("a")] };
}

afterEach(() => {
    TestBed.inject(ToastService).clear();
});

describe("GroupSectionsLinksComponent", () => {
    it("lista los ocho enlaces del mockup en su orden y, al final, «Ver reportes» y «Ver categorías»", () => {
        expect(SECTION_LINKS.map((link) => [link.icon, link.label, link.path])).toEqual([
            ["receipt_long", "Ver gastos del grupo", "/gastos-grupo"],
            ["balance", "Ver balances y plan", "/balances"],
            ["home", "Ver deudas del hogar", "/deudas"],
            ["trending_up", "Ver préstamos", "/prestamos"],
            ["savings", "Ver inversiones", "/inversiones"],
            ["pie_chart", "Ver presupuestos", "/presupuestos"],
            ["shopping_cart", "Ver listas compartidas", "/listas"],
            ["history", "Ver actividad", "/actividad"],
            ["bar_chart", "Ver reportes", "/reportes"],
            ["category", "Ver categorías", "/categorias"],
        ]);
    });

    it("escritorio: píldoras min-h-9 px-gutter-sm label-md con icono de 16 px, sin caja propia ni sección", () => {
        const { el, links } = setup();
        expect(el.classList.contains("contents")).toBe(true);
        expect(el.querySelector("section")).toBeNull();
        expect(links().map((a) => spacedText(a))).toEqual(SECTION_LINKS.map((link) => link.label));
        for (const a of links()) {
            for (const name of [
                "min-h-9",
                "px-gutter-sm",
                "gap-gutter-xs",
                "rounded-full",
                "border-outline-variant",
                "bg-surface",
                "text-label-md",
                "whitespace-nowrap",
                "hover:bg-surface-container",
            ]) {
                expect(a.classList.contains(name), name).toBe(true);
            }
            const icon = query(a, ".material-symbols-outlined");
            expect(icon.className).toContain("text-[16px]");
            expect(icon.getAttribute("aria-hidden")).toBe("true");
        }
    });

    it("móvil: sección «Secciones del grupo» desplazable con chips min-h-11 px-gutter-md shrink-0", () => {
        const { el, links } = setup(true);
        const section = query(el, "section");
        expect(section.getAttribute("aria-label")).toBe("Secciones del grupo");
        for (const name of ["flex", "items-center", "gap-gutter-sm", "overflow-x-auto", "pb-1"]) {
            expect(section.classList.contains(name), name).toBe(true);
        }
        expect(links()).toHaveLength(10);
        for (const a of links()) {
            for (const name of ["min-h-11", "px-gutter-md", "shrink-0", "text-label-md"]) {
                expect(a.classList.contains(name), name).toBe(true);
            }
            expect(a.classList.contains("min-h-9")).toBe(false);
        }
    });

    it("conserva los data-testid previos y añade los nuevos", () => {
        const { links } = setup();
        expect(links().map((a) => a.getAttribute("data-testid"))).toEqual([
            "view-expenses",
            "view-balances",
            "view-debts",
            "view-loans",
            "view-investments",
            "view-budgets",
            "view-lists",
            "view-activity",
            "view-reports",
            "view-categories",
        ]);
    });

    it("préstamos e inversiones llevan ?hogar= del grupo; los demás no llevan consulta", () => {
        const { links } = setup();
        const hrefs = links().map((a) => a.getAttribute("href"));
        expect(hrefs[3]).toBe(`/prestamos?hogar=${GROUP}`);
        expect(hrefs[4]).toBe(`/inversiones?hogar=${GROUP}`);
        for (const [index, href] of hrefs.entries()) {
            if (index !== 3 && index !== 4) {
                expect(href, String(index)).not.toContain("?");
            }
        }
    });

    it("cada uno de los diez enlaces activa este grupo si había otro y avisa «Hogar activo: {grupo}»", () => {
        for (let index = 0; index < SECTION_LINKS.length; index++) {
            TestBed.resetTestingModule();
            const env = setup(false, "otro");
            env.links()[index]?.click();
            expect(env.select, SECTION_LINKS[index]?.testId).toHaveBeenCalledWith(GROUP);
            expect(env.toasts(), SECTION_LINKS[index]?.testId).toEqual(["Hogar activo: Familia Gómez"]);
        }
    });

    it("con este hogar ya activo el clic solo navega: ni selecciona ni avisa", () => {
        const { links, select, toasts } = setup(false, GROUP);
        links()[1]?.click();
        links()[3]?.click();
        expect(select).not.toHaveBeenCalled();
        expect(toasts()).toEqual([]);
    });

    it("en móvil los chips activan igual que las píldoras de escritorio", () => {
        const { links, select, toasts } = setup(true, "otro");
        links()[0]?.click();
        expect(select).toHaveBeenCalledWith(GROUP);
        expect(toasts()).toEqual(["Hogar activo: Familia Gómez"]);
    });
});
