import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type SessionUser } from "@app/core/auth";
import { PREFERENCES_STORAGE, PreferencesService } from "@app/core/preferences";
import { THEME_STORAGE } from "@app/core/theme";
import { NOW, TIME_ZONE, ToastService, formatCurrency, formatLocale } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { PreferencesSectionComponent } from "./preferences-section.component";

const USER: SessionUser = {
    id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11",
    email: "ana@example.com",
    name: "Ana",
    role: "MEMBER",
    createdAt: "2026-12-05T10:00:00.000Z",
};
const URL = `/api/v1/usuarios/${USER.id}/preferencias`;
const SAVED_AT = "2026-12-15T18:00:00.000Z";

const CURRENCIES = [
    "ARS",
    "AUD",
    "BRL",
    "CAD",
    "CHF",
    "COP",
    "CRC",
    "DOP",
    "EUR",
    "GBP",
    "GTQ",
    "MXN",
    "PEN",
    "USD",
    "UYU",
].map((code) => ({ code, name: code, minorUnits: 2 }));
const LOCALES = ["en-GB", "en-US", "es-AR", "es-CO", "es-ES", "es-MX", "pt-BR"].map((code) => ({ code, name: code }));

class FakeStorage {
    readonly data = new Map<string, string>();
    getItem(key: string) {
        return this.data.get(key) ?? null;
    }
    setItem(key: string, value: string) {
        this.data.set(key, value);
    }
    removeItem(key: string) {
        this.data.delete(key);
    }
}

function body(patch: Record<string, unknown> = {}) {
    return { userId: USER.id, currency: "MXN", locale: "es-MX", theme: "LIGHT", updatedAt: null, ...patch };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

interface Options {
    preferences?: Record<string, unknown> | "failed";
    catalogs?: "ready" | "pending";
}

async function setup({ preferences = body(), catalogs = "ready" }: Options = {}) {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { user: signal<SessionUser | null>(USER) } },
            { provide: PREFERENCES_STORAGE, useValue: new FakeStorage() },
            { provide: THEME_STORAGE, useValue: new FakeStorage() },
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(PreferencesService);
    const loading = service.load();
    if (preferences === "failed") {
        http.expectOne(URL).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "x" },
        );
    } else {
        http.expectOne(URL).flush(preferences);
    }
    await loading;
    const fixture = TestBed.createComponent(PreferencesSectionComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    if (preferences === "failed") {
        // Al abrirse con la carga fallida el perfil reintenta; aquí el reintento también falla.
        http.expectOne(URL).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "x" },
        );
        await tick();
        fixture.detectChanges();
    }
    if (catalogs === "ready") {
        http.expectOne("/api/v1/monedas").flush({ data: CURRENCIES });
        http.expectOne("/api/v1/locales").flush({ data: LOCALES });
        await tick();
        fixture.detectChanges();
    }
    return { fixture, http, service, el: fixture.nativeElement as HTMLElement, toasts: TestBed.inject(ToastService) };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

function currencySelect(el: HTMLElement): HTMLSelectElement {
    return query(el, "[data-testid='preferences-currency'] select") as HTMLSelectElement;
}

function localeSelect(el: HTMLElement): HTMLSelectElement {
    return query(el, "[data-testid='preferences-locale'] select") as HTMLSelectElement;
}

function choose(ctx: Ctx, select: HTMLSelectElement, value: string): void {
    select.value = value;
    select.dispatchEvent(new Event("change"));
    ctx.fixture.detectChanges();
}

function saveButton(el: HTMLElement): HTMLButtonElement {
    return queryButton(el, "button[type='submit']");
}

function resetButton(el: HTMLElement): HTMLButtonElement {
    const found = [...el.querySelectorAll("button")].find((button) => button.textContent.includes("Restablecer"));
    if (!found) {
        throw new Error("Falta el botón Restablecer");
    }
    return found;
}

function alerts(el: HTMLElement): string[] {
    return [...el.querySelectorAll("zx-alert")].map((alert) => alert.textContent.trim());
}

function patch(http: HttpTestingController): TestRequest {
    return http.expectOne((request) => request.method === "PATCH" && request.url === URL);
}

async function save(ctx: Ctx): Promise<void> {
    saveButton(ctx.el).click();
    ctx.fixture.detectChanges();
    await Promise.resolve();
}

async function settle(fixture: ComponentFixture<PreferencesSectionComponent>): Promise<void> {
    await tick();
    fixture.detectChanges();
    await tick();
    fixture.detectChanges();
}

afterEach(() => {
    document.body.replaceChildren();
    document.documentElement.removeAttribute("data-theme");
});

describe("PreferencesSectionComponent: filas y textos (R5)", () => {
    it("tiene tres filas: tema, moneda y formato regional con sus ayudas exactas", async () => {
        const { el } = await setup();
        const rows = el.querySelectorAll("ul > li");
        expect(rows).toHaveLength(3);
        expect(el.querySelector("ul")?.classList.contains("divide-y")).toBe(true);
        expect(rows[0].textContent).toContain("Modo oscuro");
        expect(rows[0].textContent).toContain("Se guarda en tu cuenta y se aplica en todos tus dispositivos.");
        expect(rows[1].querySelector("label")?.textContent.trim()).toBe("Moneda");
        expect(rows[1].textContent).toContain(
            "Solo cambia el símbolo y el formato de tus montos. No convierte ni modifica tus cantidades. Los avisos y las exportaciones que genera el servidor siguen escritos en pesos.",
        );
        expect(rows[2].querySelector("label")?.textContent.trim()).toBe("Formato regional");
        expect(rows[2].textContent).toContain(
            "Cambia cómo se escriben cifras y fechas. Los textos de la aplicación siguen en español.",
        );
        expect(el.textContent).toContain("Valores por defecto: peso mexicano, español de México y tema claro.");
    });

    it("las etiquetas de las opciones salen en español y el valor es el código", async () => {
        const { el } = await setup();
        const options = [...currencySelect(el).options];
        expect(options).toHaveLength(15);
        expect(options.find((option) => option.value === "MXN")?.textContent.trim()).toBe("MXN · peso mexicano");
        expect(currencySelect(el).value).toBe("MXN");
        expect(localeSelect(el).value).toBe("es-MX");
        expect([...localeSelect(el).options].find((option) => option.value === "es-MX")?.textContent.trim()).toBe(
            "español de México",
        );
    });

    it("cada ayuda queda asociada a su selector con aria-describedby", async () => {
        const { el } = await setup();
        for (const select of [currencySelect(el), localeSelect(el)]) {
            const describedBy = select.getAttribute("aria-describedby") ?? "";
            expect(describedBy).not.toBe("");
            expect(el.querySelector(`#${describedBy.split(" ")[0] ?? ""}`)?.textContent.trim().length).toBeGreaterThan(
                10,
            );
        }
    });

    it("selectores y botones miden 44 px y usan clases de movimiento y tokens", async () => {
        const { el } = await setup();
        expect(el.classList.contains("zx-content-in")).toBe(true);
        for (const control of [currencySelect(el), localeSelect(el), saveButton(el), resetButton(el)]) {
            expect(control.className).toContain("min-h-11");
        }
        expect(el.querySelector("[data-testid='preferences-preview']")?.className).toContain(
            "bg-surface-container-low",
        );
        expect(el.innerHTML).not.toMatch(/light-|dark-/);
    });
});

describe("PreferencesSectionComponent: vista previa (R5)", () => {
    it("escribe el borrador de los selectores sin tocar FormatSettings", async () => {
        const ctx = await setup();
        const money = () => query(ctx.el, "[data-testid='preview-money']").textContent.trim();
        const date = () => query(ctx.el, "[data-testid='preview-date']").textContent.trim();
        expect(money()).toBe("$12,345.67");
        expect(date()).toBe("Domingo, 6 de diciembre");
        choose(ctx, currencySelect(ctx.el), "USD");
        choose(ctx, localeSelect(ctx.el), "en-US");
        expect(money()).toBe("$12,345.67");
        expect(date()).toBe("Sunday, December 6");
        choose(ctx, currencySelect(ctx.el), "EUR");
        choose(ctx, localeSelect(ctx.el), "es-ES");
        expect(money()).toContain("12.345,67");
        expect(money()).toContain("€");
        choose(ctx, currencySelect(ctx.el), "COP");
        expect(money()).toContain("12.345,67");
        expect(formatCurrency()).toBe("MXN");
        expect(formatLocale()).toBe("es-MX");
    });

    it("es una región con role status y la cifra lleva la animación de valor", async () => {
        const { el } = await setup();
        const preview = query(el, "[data-testid='preferences-preview']");
        expect(preview.getAttribute("role")).toBe("status");
        expect(preview.getAttribute("aria-live")).toBe("polite");
        const money = query(el, "[data-testid='preview-money']");
        expect(money.classList.contains("zx-value-flash")).toBe(false);
    });

    it("al cambiar el borrador la cifra recibe zx-value-flash", async () => {
        const ctx = await setup();
        choose(ctx, currencySelect(ctx.el), "USD");
        await settle(ctx.fixture);
        expect(query(ctx.el, "[data-testid='preview-money']").classList.contains("zx-value-flash")).toBe(true);
    });
});

describe("PreferencesSectionComponent: botones y bloqueos (R5, R6)", () => {
    it("«Guardar preferencias» está bloqueado sin cambios y se habilita con uno", async () => {
        const ctx = await setup();
        expect(saveButton(ctx.el).textContent.trim()).toBe("Guardar preferencias");
        expect(saveButton(ctx.el).getAttribute("aria-disabled")).toBe("true");
        choose(ctx, currencySelect(ctx.el), "USD");
        expect(saveButton(ctx.el).getAttribute("aria-disabled")).toBeNull();
    });

    it("bloqueado con los catálogos pendientes y con esqueleto en su lugar", async () => {
        const { el, http } = await setup({ catalogs: "pending" });
        expect(el.querySelectorAll("zx-skeleton")).toHaveLength(2);
        expect(el.querySelector("select")).toBeNull();
        expect(saveButton(el).getAttribute("aria-disabled")).toBe("true");
        http.expectOne("/api/v1/monedas");
        http.expectOne("/api/v1/locales");
    });

    it("«Restablecer» está bloqueado en el estado de fábrica y se habilita con otra moneda guardada", async () => {
        const factory = await setup();
        expect(resetButton(factory.el).getAttribute("aria-disabled")).toBe("true");
        TestBed.resetTestingModule();
        const custom = await setup({ preferences: body({ currency: "USD", updatedAt: SAVED_AT }) });
        expect(resetButton(custom.el).getAttribute("aria-disabled")).toBeNull();
        expect(currencySelect(custom.el).value).toBe("USD");
    });

    it("con el guardado en vuelo el botón muestra «Guardando…» y un segundo clic no envía otra petición", async () => {
        const ctx = await setup();
        choose(ctx, currencySelect(ctx.el), "USD");
        await save(ctx);
        expect(saveButton(ctx.el).textContent).toContain("Guardando…");
        saveButton(ctx.el).click();
        saveButton(ctx.el).click();
        const request = patch(ctx.http);
        request.flush(body({ currency: "USD", updatedAt: SAVED_AT }));
        await settle(ctx.fixture);
        ctx.http.verify();
    });
});

describe("PreferencesSectionComponent: guardado (R6)", () => {
    it("el primer guardado envía la moneda y el tema vigente, avisa y deja el botón bloqueado", async () => {
        const ctx = await setup();
        choose(ctx, currencySelect(ctx.el), "USD");
        choose(ctx, localeSelect(ctx.el), "en-US");
        await save(ctx);
        const request = patch(ctx.http);
        expect(request.request.body).toEqual({ currency: "USD", locale: "en-US", theme: "LIGHT" });
        request.flush(body({ currency: "USD", locale: "en-US", updatedAt: SAVED_AT }));
        await settle(ctx.fixture);
        expect(ctx.toasts.toasts().map((toast) => toast.message)).toContain("Preferencias guardadas.");
        expect(formatCurrency()).toBe("USD");
        expect(formatLocale()).toBe("en-US");
        expect(saveButton(ctx.el).getAttribute("aria-disabled")).toBe("true");
    });

    it("el segundo guardado envía solo lo que cambió", async () => {
        const ctx = await setup({ preferences: body({ currency: "USD", updatedAt: SAVED_AT }) });
        choose(ctx, localeSelect(ctx.el), "es-ES");
        await save(ctx);
        const request = patch(ctx.http);
        expect(request.request.body).toEqual({ locale: "es-ES" });
        request.flush(body({ currency: "USD", locale: "es-ES", updatedAt: SAVED_AT }));
        await settle(ctx.fixture);
    });

    it("si el servidor devuelve otro valor, los selectores muestran ese", async () => {
        const ctx = await setup({ preferences: body({ updatedAt: SAVED_AT }) });
        choose(ctx, currencySelect(ctx.el), "USD");
        await save(ctx);
        patch(ctx.http).flush(body({ currency: "EUR", updatedAt: SAVED_AT }));
        await settle(ctx.fixture);
        expect(currencySelect(ctx.el).value).toBe("EUR");
    });

    it("una moneda fuera del catálogo se antepone como «ya no disponible» y se puede cambiar", async () => {
        const ctx = await setup({ preferences: body({ currency: "KWD", updatedAt: SAVED_AT }) });
        const first = currencySelect(ctx.el).options[0];
        expect(first.value).toBe("KWD");
        expect(first.textContent.trim()).toBe("KWD (ya no disponible)");
        expect(currencySelect(ctx.el).value).toBe("KWD");
        choose(ctx, currencySelect(ctx.el), "MXN");
        expect(ctx.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    });
});

describe("PreferencesSectionComponent: errores (R7)", () => {
    function failWith(http: HttpTestingController, status: number, code: string, details: unknown[] = []): void {
        patch(http).flush({ error: { code, message: "x", details } }, { status, statusText: "err" });
    }

    it("un 400 en currency muestra el mensaje bajo el selector y manda el foco ahí", async () => {
        const ctx = await setup({ preferences: body({ updatedAt: SAVED_AT }) });
        choose(ctx, currencySelect(ctx.el), "USD");
        await save(ctx);
        failWith(ctx.http, 400, "invalid_request", [{ field: "currency", message: "Invalid value." }]);
        await settle(ctx.fixture);
        const row = query(ctx.el, "[data-testid='preferences-currency']");
        expect(row.textContent).toContain("Elige una moneda de la lista.");
        expect(alerts(ctx.el)).toEqual([]);
        expect(document.activeElement).toBe(currencySelect(ctx.el));
        expect(row.querySelector(".zx-error-msg")).not.toBeNull();
        expect(currencySelect(ctx.el).value).toBe("USD");
        expect(saveButton(ctx.el).textContent.trim()).toBe("Guardar preferencias");
    });

    it("un 400 en locale muestra «Elige un formato regional de la lista.» bajo su selector", async () => {
        const ctx = await setup({ preferences: body({ updatedAt: SAVED_AT }) });
        choose(ctx, localeSelect(ctx.el), "en-US");
        await save(ctx);
        failWith(ctx.http, 400, "invalid_request", [{ field: "locale", message: "Invalid value." }]);
        await settle(ctx.fixture);
        expect(query(ctx.el, "[data-testid='preferences-locale']").textContent).toContain(
            "Elige un formato regional de la lista.",
        );
        expect(document.activeElement).toBe(localeSelect(ctx.el));
    });

    it("un 400 con ambos campos los muestra y el foco va al primero", async () => {
        const ctx = await setup({ preferences: body({ updatedAt: SAVED_AT }) });
        choose(ctx, currencySelect(ctx.el), "USD");
        choose(ctx, localeSelect(ctx.el), "en-US");
        await save(ctx);
        failWith(ctx.http, 400, "invalid_request", [
            { field: "currency", message: "Invalid value." },
            { field: "locale", message: "Invalid value." },
        ]);
        await settle(ctx.fixture);
        expect(ctx.el.textContent).toContain("Elige una moneda de la lista.");
        expect(ctx.el.textContent).toContain("Elige un formato regional de la lista.");
        expect(document.activeElement).toBe(currencySelect(ctx.el));
    });

    it.each([
        ["body", "At least one field is required."],
        ["x", "Unknown field."],
    ])("un 400 sin campo conocido (%s) da el aviso general", async (field, message) => {
        const ctx = await setup({ preferences: body({ updatedAt: SAVED_AT }) });
        choose(ctx, currencySelect(ctx.el), "USD");
        await save(ctx);
        failWith(ctx.http, 400, "invalid_request", [{ field, message }]);
        await settle(ctx.fixture);
        expect(alerts(ctx.el)[0]).toContain("No pudimos guardar tus preferencias.");
    });

    it.each([
        [404, "not_found"],
        [429, "too_many_requests"],
        [500, "internal_server_error"],
    ])("un %s da el aviso general y conserva la selección", async (status, code) => {
        const ctx = await setup({ preferences: body({ updatedAt: SAVED_AT }) });
        choose(ctx, currencySelect(ctx.el), "USD");
        await save(ctx);
        failWith(ctx.http, status, code);
        await settle(ctx.fixture);
        expect(alerts(ctx.el)[0]).toContain("No pudimos guardar tus preferencias.");
        expect(alerts(ctx.el)[0]).not.toMatch(/internal|Unexpected/i);
        expect(currencySelect(ctx.el).value).toBe("USD");
        expect(saveButton(ctx.el).textContent.trim()).toBe("Guardar preferencias");
        expect(saveButton(ctx.el).getAttribute("aria-disabled")).toBeNull();
    });

    it("un fallo de red da el aviso general y el reintento exitoso lo limpia", async () => {
        const ctx = await setup({ preferences: body({ updatedAt: SAVED_AT }) });
        choose(ctx, currencySelect(ctx.el), "USD");
        await save(ctx);
        patch(ctx.http).error(new ProgressEvent("error"));
        await settle(ctx.fixture);
        expect(alerts(ctx.el)[0]).toContain("No hay conexión con el servidor");
        await save(ctx);
        patch(ctx.http).flush(body({ currency: "USD", updatedAt: SAVED_AT }));
        await settle(ctx.fixture);
        expect(alerts(ctx.el)).toEqual([]);
        expect(ctx.toasts.toasts().map((toast) => toast.message)).toContain("Preferencias guardadas.");
    });
});

describe("PreferencesSectionComponent: carga y catálogos (R1, R4)", () => {
    it("con la carga fallida muestra el aviso, deshabilita los selectores y «Reintentar» pide de nuevo", async () => {
        const ctx = await setup({ preferences: "failed" });
        expect(alerts(ctx.el)[0]).toContain("No pudimos cargar tus preferencias.");
        expect(currencySelect(ctx.el).disabled).toBe(true);
        expect(localeSelect(ctx.el).disabled).toBe(true);
        const retry = queryButton(ctx.el, "[data-testid='preferences-load-error'] button");
        expect(retry.textContent.trim()).toBe("Reintentar");
        retry.click();
        ctx.http.expectOne(URL).flush(body({ currency: "USD", updatedAt: SAVED_AT }));
        await settle(ctx.fixture);
        expect(alerts(ctx.el)).toEqual([]);
        expect(currencySelect(ctx.el).disabled).toBe(false);
        expect(currencySelect(ctx.el).value).toBe("USD");
    });

    it("un catálogo caído muestra el aviso con «Reintentar» que repite solo ese catálogo", async () => {
        const ctx = await setup({ catalogs: "pending" });
        ctx.http
            .expectOne("/api/v1/monedas")
            .flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "x" });
        ctx.http.expectOne("/api/v1/locales").flush({ data: LOCALES });
        await settle(ctx.fixture);
        const row = query(ctx.el, "[data-testid='preferences-currency']");
        expect(row.textContent).toContain("No pudimos cargar las monedas.");
        expect(currencySelect(ctx.el).options).toHaveLength(1);
        expect(currencySelect(ctx.el).disabled).toBe(true);
        expect(saveButton(ctx.el).getAttribute("aria-disabled")).toBe("true");
        queryButton(row, "button").click();
        ctx.http.expectOne("/api/v1/monedas").flush({ data: CURRENCIES });
        await settle(ctx.fixture);
        ctx.http.verify();
        expect(currencySelect(ctx.el).options).toHaveLength(15);
        expect(localeSelect(ctx.el).disabled).toBe(false);
    });

    it("abrir la sección dos veces no repite los catálogos", async () => {
        const ctx = await setup();
        TestBed.createComponent(PreferencesSectionComponent);
        ctx.http.verify();
    });
});

describe("PreferencesSectionComponent: restablecer (R8)", () => {
    it("envía tres null, aplica la respuesta, avisa y reasienta los selectores", async () => {
        const ctx = await setup({
            preferences: body({ currency: "USD", locale: "en-US", theme: "DARK", updatedAt: SAVED_AT }),
        });
        resetButton(ctx.el).click();
        ctx.fixture.detectChanges();
        const request = patch(ctx.http);
        expect(request.request.body).toEqual({ currency: null, locale: null, theme: null });
        request.flush(body({ updatedAt: "2026-12-16T00:00:00.000Z" }));
        await settle(ctx.fixture);
        expect(ctx.toasts.toasts().map((toast) => toast.message)).toContain("Preferencias restablecidas.");
        expect(currencySelect(ctx.el).value).toBe("MXN");
        expect(localeSelect(ctx.el).value).toBe("es-MX");
        expect(resetButton(ctx.el).getAttribute("aria-disabled")).toBe("true");
        expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    });

    it("un error de restablecer conserva el estado y avisa", async () => {
        const ctx = await setup({ preferences: body({ currency: "USD", updatedAt: SAVED_AT }) });
        resetButton(ctx.el).click();
        patch(ctx.http).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "x" },
        );
        await settle(ctx.fixture);
        expect(alerts(ctx.el)[0]).toContain("No pudimos guardar tus preferencias.");
        expect(currencySelect(ctx.el).value).toBe("USD");
    });
});

describe("PreferencesSectionComponent: cambios sin guardar (R14)", () => {
    it("hasUnsavedChanges refleja la diferencia con lo confirmado y no cuenta el tema", async () => {
        const ctx = await setup();
        const component = ctx.fixture.componentInstance;
        expect(component.hasUnsavedChanges()).toBe(false);
        queryButton(ctx.el, "button[role='switch']").click();
        ctx.fixture.detectChanges();
        expect(component.hasUnsavedChanges()).toBe(false);
        patch(ctx.http).flush(body({ theme: "DARK", updatedAt: SAVED_AT }));
        await settle(ctx.fixture);
        choose(ctx, currencySelect(ctx.el), "USD");
        expect(component.hasUnsavedChanges()).toBe(true);
        component.discardChanges();
        ctx.fixture.detectChanges();
        expect(component.hasUnsavedChanges()).toBe(false);
        expect(currencySelect(ctx.el).value).toBe("MXN");
    });

    it("es falso tras guardar", async () => {
        const ctx = await setup({ preferences: body({ updatedAt: SAVED_AT }) });
        choose(ctx, currencySelect(ctx.el), "USD");
        expect(ctx.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
        await save(ctx);
        patch(ctx.http).flush(body({ currency: "USD", updatedAt: SAVED_AT }));
        await settle(ctx.fixture);
        expect(ctx.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    });
});

describe("PreferencesSectionComponent: tema (R3)", () => {
    it("el interruptor envía un PATCH con el tema y no deshabilita nada en vuelo", async () => {
        const ctx = await setup({ preferences: body({ updatedAt: SAVED_AT }) });
        const toggle = queryButton(ctx.el, "button[role='switch']");
        toggle.click();
        ctx.fixture.detectChanges();
        expect(toggle.getAttribute("aria-checked")).toBe("true");
        expect(toggle.disabled).toBe(false);
        const request = patch(ctx.http);
        expect(request.request.body).toEqual({ theme: "DARK" });
        request.flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "x" });
        await settle(ctx.fixture);
        expect(toggle.getAttribute("aria-checked")).toBe("false");
        expect(ctx.toasts.toasts()[0]?.message).toContain("No se pudo guardar el tema en tu cuenta.");
    });
});
