import { BreakpointObserver } from "@angular/cdk/layout";
import { TestBed } from "@angular/core/testing";
import { of } from "rxjs";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import type { GlobalMovement } from "../movements/movement-model";
import { globalMovement } from "./dashboard-fixtures";
import { DashboardRecentComponent } from "./dashboard-recent.component";

function setup(movements: GlobalMovement[], canWrite = true, extra: { today?: string; phone?: boolean } = {}) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-12T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
            {
                provide: BreakpointObserver,
                useValue: { observe: () => of({ matches: extra.phone === true, breakpoints: {} }) },
            },
        ],
    });
    const fixture = TestBed.createComponent(DashboardRecentComponent);
    fixture.componentRef.setInput("movements", movements);
    fixture.componentRef.setInput("canWrite", canWrite);
    if (extra.today !== undefined) {
        fixture.componentRef.setInput("today", extra.today);
    }
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, rows: () => [...el.querySelectorAll("zx-dashboard-movement-row")] };
}

describe("DashboardRecentComponent", () => {
    it("muestra los 5 más recientes en filas compactas y los otros 5 en «Ver 5 más», sin perder ninguno", () => {
        const movements = Array.from({ length: 10 }, (_, index) =>
            globalMovement({ id: `m${String(index)}`, description: `Mov ${String(index)}` }),
        );
        const v = setup(movements);
        const visible = [...v.el.querySelectorAll("[data-testid='recent-list'] > zx-dashboard-movement-row")];
        const rest = [...v.el.querySelectorAll("[data-testid='recent-rest'] > zx-dashboard-movement-row")];
        expect(visible).toHaveLength(5);
        expect(rest).toHaveLength(5);
        expect(spacedText(visible[0])).toContain("Mov 0");
        expect(spacedText(rest[4])).toContain("Mov 9");
        expect(spacedText(query(v.el, "zx-disclosure summary"))).toBe("Ver 5 más");
        expect((query(v.el, "zx-disclosure details") as HTMLDetailsElement).open).toBe(false);
        expect(v.el.querySelectorAll("zx-dashboard-movement-row button, zx-dashboard-movement-row a")).toHaveLength(0);
    });

    it("con 5 movimientos o menos no hay «Ver N más»", () => {
        const v = setup([globalMovement({ id: "a" }), globalMovement({ id: "b" })]);
        expect(v.el.querySelector("zx-disclosure")).toBeNull();
    });

    it("los totales del mes ya no se repiten aquí: viven en el saldo", () => {
        const v = setup([globalMovement()]);
        expect(v.el.querySelector("zx-movement-totals")).toBeNull();
        expect(v.el.querySelector("[data-testid^='total-']")).toBeNull();
    });

    it("lista diez movimientos de los tres tipos con filas globales", () => {
        const movements = Array.from({ length: 10 }, (_, index) =>
            globalMovement({
                id: `m${String(index)}`,
                type: (["INCOME", "EXPENSE", "TRANSFER"] as const)[index % 3],
                destinationAccountId: index % 3 === 2 ? "otra" : null,
                destinationAccountName: index % 3 === 2 ? "Ahorro" : null,
            }),
        );
        const v = setup(movements);
        expect(v.rows()).toHaveLength(10);
        expect(query(v.el, "h2").textContent.trim()).toBe("Movimientos de hoy");
        expect(query(v.el, "ul").getAttribute("aria-label")).toBe("Lista de movimientos");
    });

    it("una transferencia se ve una vez con «Origen → Destino» y su texto accesible", () => {
        const v = setup([
            globalMovement({
                type: "TRANSFER",
                accountName: "Nómina BBVA",
                destinationAccountId: "x",
                destinationAccountName: "Ahorro",
                description: "",
                amountInCents: 50_000,
            }),
        ]);
        expect(spacedText(v.rows()[0])).toContain("Nómina BBVA → Ahorro");
        expect(v.rows()[0].querySelector(".sr-only")?.textContent.trim()).toBe(
            "Transferencia de $500.00 de Nómina BBVA a Ahorro",
        );
    });

    it("ofrece «Ver todos» hacia /movimientos", () => {
        const v = setup([globalMovement()]);
        const link = [...v.el.querySelectorAll("a")].find((a) => a.textContent.trim() === "Ver todos");
        expect(link?.getAttribute("href")).toBe("/movimientos");
    });

    it("vacío con escritura: «Aún no tienes movimientos» y «Registrar movimiento» como modal", () => {
        const v = setup([], true);
        expect(query(v.el, "zx-empty-state h2").textContent.trim()).toBe("Aún no tienes movimientos");
        const action = query(v.el, "zx-empty-state a");
        expect(action.textContent.trim()).toBe("Registrar movimiento");
        expect(action.getAttribute("href")).toContain("(modal:movimiento/nuevo)");
    });

    it("vacío de un lector: sin acción de registro", () => {
        const v = setup([], false);
        expect(v.el.querySelector("zx-empty-state a")).toBeNull();
        expect(v.el.textContent).toContain("Cuando haya movimientos, aparecerán aquí.");
    });
});

describe("DashboardRecentComponent: filtro local", () => {
    const debt = {
        debtId: "d1000000-0000-4000-8000-000000000001",
        contactName: "Carlos",
        amountInCents: 10_000,
        remainingInCents: 10_000,
        status: "ACTIVE" as const,
    };
    const mixed = () => [
        globalMovement({ id: "e1", type: "EXPENSE", description: "Súper" }),
        globalMovement({ id: "e2", type: "EXPENSE", description: "Cena", receivable: [debt] }),
        globalMovement({ id: "i1", type: "INCOME", description: "Quincena" }),
        globalMovement({ id: "t1", type: "TRANSFER", destinationAccountName: "Ahorro", description: "Pago parcial" }),
    ];
    const press = (v: ReturnType<typeof setup>, label: string) => {
        const button = [...v.el.querySelectorAll("zx-dashboard-segmented button")].find(
            (b) => b.textContent.trim() === label,
        );
        (button as HTMLElement).click();
        v.fixture.detectChanges();
    };

    it("el chip de reembolso va en éxito, no en el color de la marca", () => {
        const v = setup([
            globalMovement({
                id: "r1",
                type: "INCOME",
                reimbursement: { debtId: "d1", collectionId: "c1", kind: "EXPENSE" },
            }),
        ]);
        const chip = [...v.el.querySelectorAll("span")].find((span) => span.textContent.trim() === "Cobro de deuda");
        expect(chip?.className).toContain("bg-success-container");
        expect(v.el.querySelector(".bg-primary-container")).toBeNull();
    });

    it("ofrece Todos, Egresos, Ingresos y Por cobrar con «Todos» activo y aria-pressed", () => {
        const v = setup(mixed());
        const group = query(v.el, "zx-dashboard-segmented [role='group']");
        expect(group.getAttribute("aria-label")).toBe("Filtrar movimientos");
        const buttons = [...group.querySelectorAll("button")];
        expect(buttons.map((b) => b.textContent.trim())).toEqual(["Todos", "Egresos", "Ingresos", "Por cobrar"]);
        expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false", "false"]);
        expect(buttons.every((b) => b.classList.contains("min-h-11"))).toBe(true);
        expect(group.className).toContain("rounded-full");
        expect(v.rows()).toHaveLength(4);
    });

    it.each([
        ["Egresos", ["Súper", "Cena"]],
        ["Ingresos", ["Quincena"]],
        ["Por cobrar", ["Cena"]],
    ])("«%s» deja solo %j sin pedir nada al backend", (label, expected) => {
        const v = setup(mixed());
        press(v, label);
        const texts = v.rows().map((row) => spacedText(row));
        expect(texts).toHaveLength(expected.length);
        expected.forEach((description, index) => {
            expect(texts[index]).toContain(description);
        });
        expect(query(v.el, `zx-dashboard-segmented button[aria-pressed='true']`).textContent.trim()).toBe(label);
    });

    it("sin coincidencias dice «Ningún movimiento reciente coincide» y volver a «Todos» restaura la lista", () => {
        const v = setup([globalMovement({ id: "e1", type: "EXPENSE" })]);
        press(v, "Ingresos");
        expect(v.rows()).toHaveLength(0);
        expect(query(v.el, "[data-testid='recent-no-match']").textContent.trim()).toBe(
            "Ningún movimiento reciente coincide",
        );
        press(v, "Todos");
        expect(v.rows()).toHaveLength(1);
        expect(v.el.querySelector("[data-testid='recent-no-match']")).toBeNull();
    });

    it("el recuento de «Ver N más» se calcula sobre lo filtrado", () => {
        const many = Array.from({ length: 12 }, (_, index) =>
            globalMovement({ id: `m${String(index)}`, type: index % 2 === 0 ? "EXPENSE" : "INCOME" }),
        );
        const v = setup(many);
        expect(spacedText(query(v.el, "zx-disclosure summary"))).toBe("Ver 7 más");
        press(v, "Egresos");
        expect(spacedText(query(v.el, "zx-disclosure summary"))).toBe("Ver 1 más");
        expect(v.rows()).toHaveLength(6);
        press(v, "Ingresos");
        expect(spacedText(query(v.el, "zx-disclosure summary"))).toBe("Ver 1 más");
    });

    it("el filtro vuelve a crear el contenido con la entrada del sistema (zx-content-in)", () => {
        const v = setup(mixed());
        const before = query(v.el, ".zx-content-in");
        press(v, "Egresos");
        const after = query(v.el, ".zx-content-in");
        expect(after.classList.contains("zx-content-in")).toBe(true);
        expect(after).not.toBe(before);
    });

    it("sin movimientos no hay filtro, solo el estado vacío", () => {
        const v = setup([]);
        expect(v.el.querySelector("zx-dashboard-segmented")).toBeNull();
    });

    it("con la fecha de hoy solo lista los movimientos de hoy y, si no hay, lo dice", () => {
        const todays = globalMovement({ id: "hoy", date: "2026-12-06T15:00:00.000Z", description: "De hoy" });
        const old = globalMovement({ id: "ayer", date: "2026-12-05T15:00:00.000Z", description: "De ayer" });
        const v = setup([todays, old], true, { today: "2026-12-06" });
        expect(v.rows()).toHaveLength(1);
        expect(spacedText(v.rows()[0])).toContain("De hoy");
        TestBed.resetTestingModule();
        const none = setup([old], true, { today: "2026-12-06" });
        expect(none.rows()).toHaveLength(0);
        expect(spacedText(query(none.el, "[data-testid='recent-none-today']"))).toBe("Hoy no hay movimientos");
        expect(none.el.querySelector("zx-empty-state")).toBeNull();
    });

    it("en móvil muestra todas las filas sin «Ver N más»", () => {
        const many = Array.from({ length: 9 }, (_, index) => globalMovement({ id: `m${String(index)}` }));
        const v = setup(many, true, { phone: true });
        expect(v.rows()).toHaveLength(9);
        expect(v.el.querySelector("zx-disclosure")).toBeNull();
    });
});
