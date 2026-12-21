import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, queryInput, spacedText } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import { OccurrenceListComponent } from "./occurrence-list.component";
import {
    confirmedOccurrence,
    DEBITO_ID,
    INTERNET_ID,
    MOVEMENT_ID,
    occurrence,
    occurrencePage,
    payment,
    posting,
    VISA_ID,
} from "./recurring-fixtures";
import type { Occurrence } from "./recurring-model";
import { API, MX, settle, TODAY_NOW } from "./recurring-testing";

@Component({
    imports: [OccurrenceListComponent],
    template: `<zx-occurrence-list
        [items]="items()"
        [payments]="payments"
        [accounts]="accounts"
        [canWrite]="canWrite()"
        [linked]="linked()"
        [grouping]="grouping()"
        origin="calendario"
        (refresh)="refreshed = refreshed + 1"
    />`,
})
class HostComponent {
    readonly items = signal<Occurrence[]>([]);
    readonly canWrite = signal(true);
    readonly linked = signal(true);
    readonly grouping = signal<"day" | "month">("day");
    readonly payments = new Map([[INTERNET_ID, payment()]]);
    readonly accounts = new Map([
        [VISA_ID, creditAccount({ id: VISA_ID, name: "Visa" })],
        [DEBITO_ID, account({ id: DEBITO_ID, name: "Nómina" })],
    ]);
    refreshed = 0;
}

function setup(items: Occurrence[], options: { canWrite?: boolean } = {}) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: NOW, useValue: () => TODAY_NOW },
            { provide: TIME_ZONE, useValue: MX },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.items.set(items);
    fixture.componentInstance.canWrite.set(options.canWrite ?? true);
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
        button: (row: HTMLElement, name: string) =>
            [...row.querySelectorAll("button")].find((b) => spacedText(b).startsWith(name)),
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

    it("cada fila muestra nombre enlazado, cuenta, categoría, monto, estado y relativo", () => {
        const v = setup([overdue]);
        const [row] = v.rows();
        const text = spacedText(row);
        expect(text).toContain("Internet");
        expect(text).toContain("Visa · Servicios");
        expect(text).toContain("$599.00");
        expect(text).toContain("Vencido");
        expect(text).toContain("Venció hace 2 días");
        expect(v.link(row, "Internet")?.getAttribute("href")).toBe(`/pagos-recurrentes/${INTERNET_ID}`);
    });

    it("sin enlaces el nombre es texto plano", () => {
        const v = setup([overdue]);
        v.host.linked.set(false);
        v.fixture.detectChanges();
        expect(v.link(v.rows()[0], "Internet")).toBeUndefined();
    });

    it("«Confirmar» solo en vencidas y la próxima; lo lejano dice «Aún no toca»", () => {
        const v = setup([overdue, next, far]);
        const [a, b, c] = v.rows();
        expect(v.link(a, "Confirmar")?.getAttribute("href")).toBe(
            `/pagos-recurrentes/${INTERNET_ID}/confirmar?ocurrencia=2026-12-12&origen=calendario`,
        );
        expect(v.link(b, "Confirmar")?.getAttribute("href")).toContain("ocurrencia=2027-01-12");
        expect(v.link(c, "Confirmar")).toBeUndefined();
        expect(spacedText(c)).toContain("Aún no toca");
    });

    it("un lector no ve «Confirmar» ni «Corregir asiento» ni «Aún no toca»", () => {
        const v = setup([overdue, far, confirmedOccurrence()], { canWrite: false });
        expect(v.el.textContent).not.toContain("Confirmar");
        expect(v.el.textContent).not.toContain("Corregir asiento");
        expect(v.el.textContent).not.toContain("Aún no toca");
    });

    it("una confirmada en proceso muestra las insignias y «Ver ciclo» enlaza al corte con ?corte=", () => {
        const v = setup([confirmedOccurrence()]);
        const [row] = v.rows();
        const text = spacedText(row);
        expect(text).toContain("Confirmado");
        expect(text).toContain("En proceso");
        expect(text).toContain("Cuenta al ciclo del 15 ene 2027");
        expect(v.link(row, "Ver ciclo")?.getAttribute("href")).toBe(`/cuentas/${VISA_ID}?corte=2027-01-15`);
        expect(v.link(row, "Confirmar")).toBeUndefined();
    });

    it("una confirmada de débito sin ciclo no ofrece «Ver ciclo»", () => {
        const v = setup([
            confirmedOccurrence({
                accountId: DEBITO_ID,
                posting: posting({ status: "POSTED", postedDate: "2026-12-12", statement: null }),
            }),
        ]);
        expect(v.link(v.rows()[0], "Ver ciclo")).toBeUndefined();
    });

    it("«Corregir asiento» abre el formulario con la fecha actual y se cierra con Cancelar", async () => {
        const v = setup([confirmedOccurrence()]);
        const [row] = v.rows();
        const toggle = v.button(row, "Corregir asiento");
        expect(toggle?.getAttribute("aria-expanded")).toBe("false");
        toggle?.click();
        await settle(v.fixture);
        expect(toggle?.getAttribute("aria-expanded")).toBe("true");
        const form = query(row, "zx-posting-fix form");
        expect(form.getAttribute("aria-label")).toBe("Corregir fecha de asiento");
        expect(spacedText(form)).toContain("Fecha de pago: 12 dic 2026");
        expect(queryInput(form, "input").value).toBe("2026-12-16");
        v.button(form, "Cancelar")?.click();
        await settle(v.fixture);
        expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    });

    it("guardar con una fecha válida envía GET y PUT, actualiza la fila y cierra", async () => {
        const v = setup([confirmedOccurrence()]);
        const [row] = v.rows();
        v.button(row, "Corregir asiento")?.click();
        await settle(v.fixture);
        const input = queryInput(row, "zx-posting-fix input");
        input.value = "2026-12-12";
        input.dispatchEvent(new Event("input"));
        query(row, "zx-posting-fix form").dispatchEvent(new Event("submit"));
        await settle(v.fixture);
        const movement = {
            id: MOVEMENT_ID,
            accountId: VISA_ID,
            type: "EXPENSE",
            amountInCents: 59_900,
            category: "UTILITIES",
            description: "Internet",
            date: "2026-12-12T18:00:00.000Z",
            postedDate: "2026-12-16",
        };
        v.http.expectOne({ method: "GET", url: `${API}/accounts/${VISA_ID}/movements/${MOVEMENT_ID}` }).flush(movement);
        await settle(v.fixture);
        const put = v.http.expectOne({ method: "PUT", url: `${API}/accounts/${VISA_ID}/movements/${MOVEMENT_ID}` });
        expect((put.request.body as { postedDate: string }).postedDate).toBe("2026-12-12");
        put.flush({ ...movement, postedDate: "2026-12-12" });
        await settle(v.fixture);
        v.http
            .expectOne((r) => r.url === `${API}/pagos-recurrentes/ocurrencias`)
            .flush(
                occurrencePage([
                    confirmedOccurrence({
                        posting: posting({ status: "POSTED", postedDate: "2026-12-12" }),
                    }),
                ]),
            );
        await settle(v.fixture);
        expect(spacedText(v.rows()[0])).not.toContain("En proceso");
        expect(row.querySelector("zx-posting-fix")).toBeNull();
    });

    it("una fecha de asiento fuera de rango no envía nada y marca el campo", async () => {
        const v = setup([confirmedOccurrence()]);
        const [row] = v.rows();
        v.button(row, "Corregir asiento")?.click();
        await settle(v.fixture);
        const input = queryInput(row, "zx-posting-fix input");
        input.value = "2026-12-11";
        input.dispatchEvent(new Event("input"));
        query(row, "zx-posting-fix form").dispatchEvent(new Event("submit"));
        await settle(v.fixture);
        v.http.expectNone(`${API}/accounts/${VISA_ID}/movements/${MOVEMENT_ID}`);
        expect(spacedText(row)).toContain("La fecha de asiento no puede ser anterior a la de pago");
    });
});
