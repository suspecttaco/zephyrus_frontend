import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { BreakpointObserver } from "@angular/cdk/layout";
import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { of } from "rxjs";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import { OccurrenceListComponent } from "./occurrence-list.component";
import {
    confirmedOccurrence,
    DEBITO_ID,
    INTERNET_ID,
    occurrence,
    payment,
    posting,
    VISA_ID,
} from "./recurring-fixtures";
import type { Occurrence } from "./recurring-model";
import { MX, TODAY_NOW } from "./recurring-testing";

@Component({
    imports: [OccurrenceListComponent],
    template: `<zx-occurrence-list
        [items]="items()"
        [payments]="payments"
        [accounts]="accounts"
        [canWrite]="canWrite()"
        [linked]="linked()"
        [grouping]="grouping()"
    />`,
})
class HostComponent {
    readonly items = signal<Occurrence[]>([]);
    readonly canWrite = signal(true);
    readonly linked = signal(true);
    readonly grouping = signal<"day" | "month">("day");
    payments = new Map([[INTERNET_ID, payment()]]);
    readonly accounts = new Map([
        [VISA_ID, creditAccount({ id: VISA_ID, name: "Visa" })],
        [DEBITO_ID, account({ id: DEBITO_ID, name: "Nómina" })],
    ]);
}

function setup(items: Occurrence[], options: { canWrite?: boolean; phone?: boolean; nextDueDate?: string } = {}) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            {
                provide: BreakpointObserver,
                useValue: { observe: () => of({ matches: options.phone ?? false, breakpoints: {} }) },
            },
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: NOW, useValue: () => TODAY_NOW },
            { provide: TIME_ZONE, useValue: MX },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.items.set(items);
    fixture.componentInstance.canWrite.set(options.canWrite ?? true);
    if (options.nextDueDate !== undefined) {
        fixture.componentInstance.payments = new Map([[INTERNET_ID, payment({ nextDueDate: options.nextDueDate })]]);
    }
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        host: fixture.componentInstance,
        el,
        http: TestBed.inject(HttpTestingController),
        rows: () => [...el.querySelectorAll<HTMLElement>("[data-testid='occurrence-row']")],
        headings: () => [...el.querySelectorAll("[data-testid='day-heading']")].map((h) => spacedText(h)),
        link: (row: HTMLElement, name: string) =>
            [...row.querySelectorAll("a")].find((a) => spacedText(a).startsWith(name)),
    };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("OccurrenceListComponent", () => {
    const overdue = occurrence({ date: "2026-12-12", status: "OVERDUE" });
    const today = occurrence({ date: "2026-12-14" });
    const next = occurrence({ date: "2027-01-12" });
    const far = occurrence({ date: "2027-02-12" });

    it("agrupa por día con «Hoy ·» en el día actual y cada día es una lista con nombre", () => {
        const v = setup([overdue, today, next]);
        expect(v.headings()).toEqual([
            "Sábado, 12 de diciembre",
            "Hoy · Lunes, 14 de diciembre",
            "Martes, 12 de enero de 2027",
        ]);
        const lists = [...v.el.querySelectorAll("ul[role='list']")];
        expect(lists.map((list) => list.getAttribute("aria-labelledby"))).toEqual([
            "occurrence-day-2026-12-12",
            "occurrence-day-2026-12-14",
            "occurrence-day-2027-01-12",
        ]);
    });

    it("agrupa por mes cuando se pide", () => {
        const v = setup([overdue, next, far]);
        v.host.grouping.set("month");
        v.fixture.detectChanges();
        expect(v.headings()).toEqual(["diciembre de 2026", "enero de 2027", "febrero de 2027"]);
    });

    it("cada fila es una tarjeta con nombre enlazado, cuenta, categoría, monto, estado y relativo", () => {
        const v = setup([overdue]);
        const [row] = v.rows();
        const article = query(row, "article");
        for (const name of ["rounded-lg", "border", "bg-surface", "p-gutter-lg"]) {
            expect(article.classList.contains(name), name).toBe(true);
        }
        const text = spacedText(row);
        expect(text).toContain("Internet");
        expect(text).toContain("Visa · Servicios");
        expect(text).toContain("$599.00");
        expect(text).toContain("Vencido");
        expect(text).toContain("Venció hace 2 días");
        const link = v.link(row, "Internet");
        expect(link?.getAttribute("href")).toBe(`/pagos-recurrentes/${INTERNET_ID}`);
        expect(link?.className).toContain("text-primary");
        expect(query(row, ".font-mono").className).toContain("text-headline-md");
        expect(query(row, ".bg-error-container")).toBeDefined();
    });

    it("«Por confirmar» lleva el icono schedule y el relativo de hoy usa el tono de aviso", () => {
        const v = setup([today]);
        const [row] = v.rows();
        const badges = [...row.querySelectorAll<HTMLElement>("span.rounded-full")];
        expect(badges.map((badge) => spacedText(badge))).toEqual(["Por confirmar", "Hoy"]);
        expect(badges[0].textContent).toContain("schedule");
        expect(badges[0].className).toContain("text-on-surface-variant");
        expect(badges[1].className).toContain("bg-warning-container");
    });

    it("sin enlaces el nombre es texto plano y el monto baja a title-lg", () => {
        const v = setup([overdue]);
        v.host.linked.set(false);
        v.host.grouping.set("month");
        v.fixture.detectChanges();
        expect(v.link(v.rows()[0], "Internet")).toBeUndefined();
        expect(query(v.rows()[0], ".font-mono").className).toContain("text-title-lg");
    });

    it("«Confirmar» solo en vencidas y la próxima, abre el modal con su ocurrencia; lo lejano dice «Aún no toca»", () => {
        const v = setup([overdue, next, far]);
        const [a, b, c] = v.rows();
        expect(v.link(a, "Confirmar")?.getAttribute("href")).toBe(
            `/(modal:pago-recurrente/${INTERNET_ID}/confirmar;ocurrencia=2026-12-12)`,
        );
        expect(v.link(b, "Confirmar")?.getAttribute("href")).toBe(
            `/(modal:pago-recurrente/${INTERNET_ID}/confirmar;ocurrencia=2027-01-12)`,
        );
        expect(v.link(c, "Confirmar")).toBeUndefined();
        expect(spacedText(c)).toContain("Aún no toca");
    });

    it("un lector no ve «Confirmar» ni «Aún no toca»", () => {
        const v = setup([overdue, far, confirmedOccurrence()], { canWrite: false });
        expect(v.el.textContent).not.toContain("Confirmar");
        expect(v.el.textContent).not.toContain("Aún no toca");
    });

    it("una confirmada en proceso muestra el estado y las insignias del asiento sin «Ver ciclo» ni «Corregir asiento»", () => {
        const v = setup([confirmedOccurrence()]);
        const [row] = v.rows();
        const text = spacedText(row);
        expect(text).toContain("Confirmado");
        expect(text).toContain("En proceso");
        expect(text).toContain("Cuenta al ciclo del 15 ene 2027");
        expect(text).not.toContain("Ver ciclo");
        expect(text).not.toContain("Corregir asiento");
        expect(v.link(row, "Confirmar")).toBeUndefined();
    });

    it("una confirmada de débito sin ciclo muestra solo el estado", () => {
        const v = setup([
            confirmedOccurrence({
                accountId: DEBITO_ID,
                posting: posting({ status: "POSTED", postedDate: "2026-12-12", statement: null }),
            }),
        ]);
        expect(spacedText(v.rows()[0])).toContain("Confirmado");
    });
});

describe("OccurrenceListComponent: móvil por mes", () => {
    const today = occurrence({ date: "2026-12-14" });
    const far = occurrence({ date: "2027-02-12" });

    function phoneSetup(items: Occurrence[], options: { canWrite?: boolean } = {}) {
        const v = setup(items, { ...options, phone: true, nextDueDate: "2026-12-14" });
        v.host.grouping.set("month");
        v.host.linked.set(false);
        v.fixture.detectChanges();
        return v;
    }

    it("cada ocurrencia es una fila con el mes, «Por confirmar» si toca, «Hoy · monto» y «Confirmar»", () => {
        const v = phoneSetup([today, far]);
        const [a, b] = v.rows();
        expect(spacedText(a)).toBe("diciembre de 2026 Por confirmar Hoy · $599.00 Confirmar Internet");
        expect(a.className).toContain("border-secondary/40");
        expect(a.className).toContain("rounded-lg");
        expect(query(a, "span.rounded-full").className).toContain("bg-secondary-container");
        expect(v.link(a, "Confirmar")?.className).toContain("bg-primary");
        expect(spacedText(b)).toBe("febrero de 2027 En 60 días · $599.00 Aún no toca");
        expect(b.className).toContain("border-outline-variant");
        expect(v.link(b, "Confirmar")).toBeUndefined();
    });

    it("una confirmada muestra «Confirmado» y un lector no ve acciones", () => {
        const v = phoneSetup([confirmedOccurrence(), today], { canWrite: false });
        expect(spacedText(v.rows()[0])).toContain("Confirmado");
        expect(v.el.textContent).not.toContain("Confirmar");
        expect(v.el.textContent).not.toContain("Aún no toca");
    });
});
