import { realCategories } from "@app/testing/categories-stub";
import { category, categoryList, ownCategoryId, personalCategories } from "@app/core/categories/categories-testing";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { provideHttpClient } from "@angular/common/http";
import { AuthService } from "@app/core/auth";
import { Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query } from "@app/testing/dom";
import { ID } from "../account-fixtures";
import { AccountMovementRowComponent } from "./account-movement-row.component";
import { movement, OTHER_ID } from "./movement-fixtures";
import type { Movement } from "./movement-model";

@Component({
    imports: [AccountMovementRowComponent],
    template: `<zx-account-movement-row
        [movement]="movement()"
        [accountId]="accountId"
        [names]="names"
        [index]="index()"
        [canWrite]="canWrite()"
        [mobileActions]="mobileActions()"
        [incomingAsIncome]="incomingAsIncome()"
    />`,
})
class HostComponent {
    readonly mobileActions = input(true);
    readonly incomingAsIncome = input(false);
    readonly movement = input.required<Movement>();
    readonly index = input(0);
    readonly canWrite = input(true);
    readonly accountId = ID;
    readonly names = new Map([[OTHER_ID, "Visa Oro"]]);
}

function render(data: Movement, canWrite = true, index = 0, mobileActions = true, incomingAsIncome = false) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentRef.setInput("movement", data);
    fixture.componentRef.setInput("canWrite", canWrite);
    fixture.componentRef.setInput("index", index);
    fixture.componentRef.setInput("mobileActions", mobileActions);
    fixture.componentRef.setInput("incomingAsIncome", incomingAsIncome);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const row = query(el, "zx-account-movement-row");
    const amount = query(row, "span.font-mono");
    return {
        row,
        amount,
        text: () => row.textContent.replace(/\s+/g, " ").trim(),
        visibleAmount: () => query(amount, "[aria-hidden='true']").textContent.trim(),
        accessibleAmount: () => query(amount, ".sr-only").textContent.trim(),
        icon: () => query(row, ".material-symbols-outlined").textContent.trim(),
        iconCircle: () => query(row, "article > div > div > span"),
        actions: () =>
            [...row.querySelectorAll("[role='group'] > *")].map((node) => node.textContent.replace(/\s+/g, " ").trim()),
    };
}

describe("AccountMovementRowComponent", () => {
    it("egreso: icono north_east en círculo de error, importe «−$1,250.00» en font-mono de error y título en h3", () => {
        const view = render(movement({ amountInCents: 125_000, description: "Café" }));
        expect(query(view.row, "h3").textContent.trim()).toBe("Café");
        expect(view.icon()).toBe("north_east");
        for (const name of ["h-10", "w-10", "rounded-full", "bg-error-container", "text-on-error-container"]) {
            expect(view.iconCircle().classList.contains(name)).toBe(true);
        }
        expect(view.visibleAmount()).toBe("−$1,250.00");
        expect(view.accessibleAmount()).toBe("Egreso de $1,250.00");
        for (const name of ["font-mono", "text-title-md", "md:text-title-lg", "text-error", "tabular-nums"]) {
            expect(view.amount.classList.contains(name)).toBe(true);
        }
    });

    it("ingreso: south_west en success-container, importe en éxito y sin «Registrar deuda»", () => {
        const view = render(movement({ type: "INCOME", amountInCents: 2_500_000, description: "Nómina quincena" }));
        expect(view.icon()).toBe("south_west");
        expect(view.iconCircle().classList.contains("bg-success-container")).toBe(true);
        expect(view.visibleAmount()).toBe("+$25,000.00");
        expect(view.amount.classList.contains("text-success")).toBe(true);
        expect(view.actions()).toEqual(["edit Editar", "delete Eliminar"]);
    });

    it("transferencia con descripción: título y «Transferencia a Visa Oro · Hoy» en la línea de fecha, importe neutro", () => {
        const view = render(
            movement({
                type: "TRANSFER",
                description: "Pago parcial",
                accountId: ID,
                destinationAccountId: OTHER_ID,
                amountInCents: 20_000,
                date: "2026-12-06T15:00:00.000Z",
            }),
        );
        expect(query(view.row, "h3").textContent.trim()).toBe("Pago parcial");
        expect(view.text()).toContain("Transferencia a Visa Oro · Hoy");
        expect(view.icon()).toBe("swap_horiz");
        expect(view.iconCircle().classList.contains("bg-surface-container")).toBe(true);
        expect(view.amount.classList.contains("text-on-surface")).toBe(true);
        expect(view.actions()).toEqual(["edit Editar", "delete Eliminar"]);
    });

    it("con incomingAsIncome el abono que llega por transferencia pinta el importe en éxito y la salida no cambia", () => {
        const incoming = movement({
            type: "TRANSFER",
            description: "Abono",
            accountId: OTHER_ID,
            destinationAccountId: ID,
            amountInCents: 20_000,
            date: "2026-12-06T15:00:00.000Z",
        });
        expect(render(incoming).amount.classList.contains("text-on-surface")).toBe(true);
        TestBed.resetTestingModule();
        const credited = render(incoming, true, 0, true, true);
        expect(credited.amount.classList.contains("text-success")).toBe(true);
        TestBed.resetTestingModule();
        const outgoing = render(
            movement({ type: "TRANSFER", accountId: ID, destinationAccountId: OTHER_ID, amountInCents: 20_000 }),
            true,
            0,
            true,
            true,
        );
        expect(outgoing.amount.classList.contains("text-on-surface")).toBe(true);
    });

    it("la fecha va en una línea body-md; con categoría el móvil la antepone («Otro · Hoy») y el escritorio la pone como chip", () => {
        const view = render(movement({ category: "OTHER", description: "Café", date: "2026-12-06T15:00:00.000Z" }));
        const date = query(view.row, "span.block");
        for (const name of ["font-body", "text-body-md", "text-on-surface-variant"]) {
            expect(date.classList.contains(name)).toBe(true);
        }
        expect(query(date, ".md\\:hidden").textContent).toBe("Otro · ");
        expect(date.textContent.trim()).toBe("Otro · Hoy");
        const chip = query(view.row, "[data-testid='category-chip']");
        expect(chip.textContent.trim()).toBe("Otro");
        for (const name of ["bg-surface-container", "text-label-sm", "rounded-full", "hidden", "md:inline-flex"]) {
            expect(chip.classList.contains(name)).toBe(true);
        }
    });

    it("sin categoría no hay chip de categoría ni prefijo móvil", () => {
        const view = render(movement({ category: null, description: "Cena" }));
        expect(view.row.querySelector("[data-testid='category-chip']")).toBeNull();
        expect(query(view.row, "span.block").textContent.trim()).toBe("Hoy");
    });

    it("con una deuda por cobrar muestra el chip «Por cobrar a Carlos Contreras» junto al título y otro compacto bajo la fecha", () => {
        const view = render(
            movement({
                description: "Cena de equipo",
                receivable: [{ debtId: "d1", contactName: "Carlos Contreras" } as Movement["receivable"][number]],
            }),
        );
        const chip = query(view.row, "[data-testid='debt-chip']");
        expect(chip.textContent.replace(/\s+/g, " ").trim()).toContain("Por cobrar a Carlos Contreras");
        expect(chip.querySelector(".material-symbols-outlined")?.textContent).toBe("person");
        expect(chip.classList.contains("bg-success-container")).toBe(true);
        const compact = query(view.row, "[data-testid='debt-chip-compact']");
        expect(compact.textContent.trim()).toBe("Por cobrar a Carlos Contreras");
        expect(compact.classList.contains("md:hidden")).toBe(true);
        expect(compact.classList.contains("bg-success-container")).toBe(true);
        expect(view.row.querySelector("a[data-testid='debt-badge-link']")).toBeNull();
    });

    it("con varias deudas dice «Por cobrar a N contactos»", () => {
        const view = render(
            movement({
                receivable: [
                    { debtId: "d1", contactName: "A" },
                    { debtId: "d2", contactName: "B" },
                ] as Movement["receivable"],
            }),
        );
        expect(query(view.row, "[data-testid='debt-chip']").textContent.replace(/\s+/g, " ")).toContain(
            "Por cobrar a 2 contactos",
        );
    });

    it("las acciones del egreso son Editar, Registrar deuda y Eliminar con sus iconos del diseño", () => {
        const view = render(movement());
        expect(view.actions()).toEqual(["edit Editar", "receipt_long Registrar deuda", "delete Eliminar"]);
        const edit = query(view.row, "[data-testid='edit-movement']");
        expect(edit.getAttribute("href")).toContain(
            `(modal:movimiento/${movement().id}/editar;cuenta=${movement().accountId})`,
        );
        expect(edit.classList.contains("min-h-11")).toBe(true);
        expect(edit.classList.contains("md:min-h-0")).toBe(true);
        expect(query(view.row, "[data-testid='register-debt']").getAttribute("href")).toContain(
            "(modal:deuda-personal/nueva;origen=movimiento;movimiento=",
        );
        expect(query(view.row, "[data-testid='delete-movement']").hasAttribute("disabled")).toBe(false);
    });

    it("las acciones se alinean bajo el título en escritorio (pl-14) y en móvil «Editar» es un enlace de 44 px", () => {
        const view = render(movement());
        const wrapper = query(view.row, "[role='group']").parentElement;
        expect(wrapper?.classList.contains("md:pl-14")).toBe(true);
        expect(query(view.row, "[role='group']").classList.contains("gap-gutter-md")).toBe(true);
        expect(query(view.row, "[data-testid='delete-movement']").classList.contains("hidden")).toBe(true);
    });

    it("una transferencia no se elimina: «Eliminar» deshabilitado y la nota «Una transferencia no se puede eliminar…»", () => {
        const view = render(
            movement({
                type: "TRANSFER",
                description: "Ahorro del mes",
                accountId: ID,
                destinationAccountId: OTHER_ID,
            }),
        );
        const remove = query(view.row, "[data-testid='delete-movement']");
        expect(remove.hasAttribute("disabled")).toBe(true);
        const note = query(view.row, "[data-testid='delete-reason']");
        expect(note.textContent.trim()).toBe(
            "Una transferencia no se puede eliminar; edítala o registra una transferencia en sentido contrario.",
        );
        expect(remove.getAttribute("aria-describedby")).toBe(note.id);
        for (const name of ["font-label", "text-label-sm", "text-on-surface-variant"]) {
            expect(note.classList.contains(name)).toBe(true);
        }
    });

    it("un egreso con deuda por cobrar tiene la nota de deudas por cobrar y conserva «Registrar deuda»", () => {
        const view = render(
            movement({ receivable: [{ debtId: "d1", contactName: "Carlos" }] as Movement["receivable"] }),
        );
        expect(query(view.row, "[data-testid='delete-reason']").textContent.trim()).toBe(
            "Este movimiento tiene deudas por cobrar y no se puede eliminar.",
        );
        expect(view.actions()).toContain("receipt_long Registrar deuda");
    });

    it("un lector no ve acciones ni notas", () => {
        const view = render(movement({ type: "TRANSFER", accountId: ID, destinationAccountId: OTHER_ID }), false);
        expect(view.row.querySelector("[role='group']")).toBeNull();
        expect(view.row.querySelector("[data-testid='delete-reason']")).toBeNull();
    });

    it("entra animada con --zx-index y el fondo cambia al pasar el ratón solo desde 768 px", () => {
        const view = render(movement(), true, 3);
        expect(view.row.classList.contains("zx-item-in")).toBe(true);
        expect(view.row.style.getPropertyValue("--zx-index")).toBe("3");
        expect(view.row.classList.contains("md:hover:bg-surface-container-low")).toBe(true);
        expect(view.row.getAttribute("role")).toBe("listitem");
    });

    it("el relleno es p-md en móvil y px-lg py-md desde 768 px", () => {
        const view = render(movement());
        const article = query(view.row, "article");
        for (const name of ["p-gutter-md", "md:px-gutter-lg", "md:py-gutter-md", "gap-gutter-xs", "md:gap-gutter-sm"]) {
            expect(article.classList.contains(name)).toBe(true);
        }
    });
});

describe("AccountMovementRowComponent: acciones en móvil", () => {
    it("con mobileActions desactivado el bloque de acciones se oculta bajo 768 px", () => {
        const view = render(movement(), true, 0, false);
        expect(query(view.row, "[role='group']").parentElement?.classList.contains("max-md:hidden")).toBe(true);
    });

    it("por defecto las acciones se ven en móvil", () => {
        const view = render(movement());
        expect(query(view.row, "[role='group']").parentElement?.classList.contains("max-md:hidden")).toBe(false);
    });
});

describe("AccountMovementRowComponent: nombre de la categoría (F69 R18)", () => {
    const PETS = ownCategoryId(1);

    it("omite la categoría mientras carga y muestra el nombre vigente, también de una archivada", async () => {
        realCategories();
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(),
                provideHttpClientTesting(),
                { provide: AuthService, useValue: { user: () => null } },
            ],
        });
        const view = render(movement({ description: "", category: PETS }));
        expect(view.text()).not.toContain(PETS);
        expect(query(view.row, "h3").textContent.trim()).toBe("Egreso");
        TestBed.inject(HttpTestingController)
            .expectOne("/api/v1/categorias")
            .flush(categoryList([...personalCategories(), category(PETS, "Mascotas", { archived: true })]));
        await new Promise((resolve) => setTimeout(resolve, 0));
        TestBed.tick();
        expect(query(view.row, "h3").textContent.trim()).toBe("Mascotas");
        expect(view.text()).not.toContain(PETS);
    });
});
