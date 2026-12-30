import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { ConfirmDialogService, NOW, TIME_ZONE, formatMoney, setFormat } from "@app/shared";
import { spacedText } from "@app/testing/dom";
import { AccountCardComponent } from "./accounts/account-card.component";
import { account, creditAccount } from "./accounts/account-fixtures";
import { DashboardBalanceComponent } from "./accounts/dashboard/dashboard-balance.component";
import { fullSummary } from "./accounts/dashboard/dashboard-fixtures";
import { InstallmentCardComponent } from "./accounts/installments/installment-card.component";
import { advancedPurchase } from "./accounts/installments/installment-fixtures";
import { formatReturn } from "./accounts/loans-investments/loans-investments-model";
import { AccountMovementRowComponent } from "./accounts/movements/account-movement-row.component";
import { movement } from "./accounts/movements/movement-fixtures";
import { describeEvent } from "./activity/activity-model";
import { event } from "./activity/activity-fixtures";
import { movementSeries } from "./reports/reports-presenters";

const NUMBERS = /\d+/g;
const plain = (text: string) => text.replaceAll("\u00a0", " ");

function digits(text: string): string {
    return (text.match(NUMBERS) ?? []).join("");
}

function providers() {
    return [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ConfirmDialogService, useValue: { confirm: vi.fn() } },
        { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
        { provide: TIME_ZONE, useValue: "America/Mexico_City" },
    ];
}

// Una pantalla por área: las mismas cifras con otro formato y sin una sola petición nueva.
describe("las pantallas siguen la preferencia sin cambiar cifras ni peticiones (R13)", () => {
    beforeEach(() => {
        TestBed.configureTestingModule({ providers: providers() });
    });

    it("tablero: saldo total", () => {
        const fixture = TestBed.createComponent(DashboardBalanceComponent);
        fixture.componentRef.setInput("accounts", fullSummary().accounts);
        fixture.componentRef.setInput("month", fullSummary().monthMovements);
        fixture.componentRef.setInput("dueInCents", 0);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const assets = () => (el.querySelector("[data-testid='assets']")?.textContent ?? "").trim();
        expect(assets()).toBe("$20,000.00");
        setFormat({ locale: "en-US", currency: "USD" });
        fixture.detectChanges();
        expect(assets()).toBe("$20,000.00");
        setFormat({ locale: "es-ES", currency: "EUR" });
        fixture.detectChanges();
        expect(plain(assets())).toBe("20.000,00 €");
        expect(digits(assets())).toBe("2000000");
        TestBed.inject(HttpTestingController).verify();
    });

    it("lista de cuentas: tarjeta de débito y de crédito", () => {
        const debit = TestBed.createComponent(AccountCardComponent);
        debit.componentRef.setInput("account", account());
        debit.componentRef.setInput("canWrite", true);
        debit.detectChanges();
        const credit = TestBed.createComponent(AccountCardComponent);
        credit.componentRef.setInput("account", creditAccount());
        credit.componentRef.setInput("canWrite", true);
        credit.detectChanges();
        const text = (fixture: typeof debit) => spacedText(fixture.nativeElement as HTMLElement);
        const before = [text(debit), text(credit)];
        expect(before[0]).toContain("$18,450.00");
        setFormat({ locale: "pt-BR", currency: "BRL" });
        debit.detectChanges();
        credit.detectChanges();
        expect(text(debit)).toContain("R$");
        expect(text(debit)).toContain("18.450,00");
        expect(digits(text(debit))).toBe(digits(before[0] ?? ""));
        expect(digits(text(credit))).toBe(digits(before[1] ?? ""));
        TestBed.inject(HttpTestingController).verify();
    });

    it("fila de movimiento", () => {
        const fixture = TestBed.createComponent(AccountMovementRowComponent);
        fixture.componentRef.setInput("movement", movement());
        fixture.componentRef.setInput("accountId", movement().accountId);
        fixture.componentRef.setInput("names", new Map());
        fixture.componentRef.setInput("index", 0);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const amount = () => (el.querySelector("span.font-mono [aria-hidden='true']")?.textContent ?? "").trim();
        const before = amount();
        expect(before).toMatch(/\$[\d,]+\.\d{2}/);
        setFormat({ locale: "es-ES", currency: "EUR" });
        fixture.detectChanges();
        expect(amount()).toContain("€");
        expect(digits(amount())).toBe(digits(before));
        TestBed.inject(HttpTestingController).verify();
    });

    it("tarjeta de compra a plazos", () => {
        const fixture = TestBed.createComponent(InstallmentCardComponent);
        fixture.componentRef.setInput("purchase", advancedPurchase());
        fixture.componentRef.setInput("cardName", "Oro");
        fixture.componentRef.setInput("canWrite", true);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const text = () => spacedText(el);
        const before = text();
        expect(before).toContain("$");
        setFormat({ locale: "en-US", currency: "USD" });
        fixture.detectChanges();
        expect(digits(text())).toBe(digits(before));
        setFormat({ locale: "es-ES", currency: "EUR" });
        fixture.detectChanges();
        expect(text()).toContain("€");
        expect(digits(text())).toBe(digits(before));
        TestBed.inject(HttpTestingController).verify();
    });
});

describe("los modelos que arman textos escriben con la preferencia vigente al construirse (R13)", () => {
    it("actividad: el importe del evento", () => {
        const item = event();
        const nameOf = () => "Luis";
        expect(describeEvent(item, nameOf)).toContain("$599.00");
        setFormat({ locale: "es-ES", currency: "EUR" });
        expect(plain(describeEvent(item, nameOf))).toContain("599,00 €");
    });

    it("reportes: serie por categoría", () => {
        const rows = [{ category: "GROCERIES", categoryName: "Supermercado", totalInCents: 123_456, percent: 12.5 }];
        expect(movementSeries(rows)[0]).toMatchObject({ displayValue: "$1,234.56", share: "12.5 %" });
        setFormat({ locale: "pt-BR", currency: "BRL" });
        const [row] = movementSeries(rows);
        expect(row.displayValue).toContain("1.234,56");
        expect(row.share).toBe("12,5 %");
        expect(row.valueInCents).toBe(123_456);
    });

    it("inversiones: rendimiento con signo y sentido", () => {
        expect(formatReturn(25_000).text).toBe("+$250.00");
        setFormat({ locale: "en-US", currency: "USD" });
        expect(formatReturn(25_000).text).toBe("+$250.00");
        setFormat({ locale: "es-ES", currency: "EUR" });
        expect(plain(formatReturn(-25_000).text)).toBe("−250,00 €");
        expect(formatReturn(25_000).sense).toBe("gain");
    });

    it("el formateo no altera los centavos recibidos", () => {
        for (const [locale, currency] of [
            ["es-MX", "MXN"],
            ["en-US", "USD"],
            ["es-ES", "EUR"],
            ["pt-BR", "BRL"],
            ["es-CO", "COP"],
        ] as const) {
            setFormat({ locale, currency });
            expect(digits(formatMoney(123_456))).toBe("123456");
        }
    });
});
