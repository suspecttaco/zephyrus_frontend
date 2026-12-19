import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { NOW } from "@app/shared";
import { PreferenceCatalogs, currencyLabel, localeLabel, withCurrentOption } from "./preference-catalogs";

const CURRENCIES = [
    ["ARS", "Argentine Peso"],
    ["AUD", "Australian Dollar"],
    ["BRL", "Brazilian Real"],
    ["CAD", "Canadian Dollar"],
    ["CHF", "Swiss Franc"],
    ["COP", "Colombian Peso"],
    ["CRC", "Costa Rican Colón"],
    ["DOP", "Dominican Peso"],
    ["EUR", "Euro"],
    ["GBP", "Pound Sterling"],
    ["GTQ", "Quetzal"],
    ["MXN", "Mexican Peso"],
    ["PEN", "Sol"],
    ["USD", "US Dollar"],
    ["UYU", "Peso Uruguayo"],
].map(([code, name]) => ({ code, name, minorUnits: 2 }));

const LOCALES = [
    ["en-GB", "English (United Kingdom)"],
    ["en-US", "English (United States)"],
    ["es-AR", "Spanish (Argentina)"],
    ["es-CO", "Spanish (Colombia)"],
    ["es-ES", "Spanish (Spain)"],
    ["es-MX", "Spanish (Mexico)"],
    ["pt-BR", "Portuguese (Brazil)"],
].map(([code, name]) => ({ code, name }));

const ZONES = [
    ["America/Mazatlan", "Mazatlan"],
    ["America/Mexico_City", "Mexico City"],
    ["Asia/Kolkata", "Kolkata"],
    ["UTC", "UTC"],
].map(([code, name]) => ({ code, name }));

const FIXED_NOW = new Date("2026-12-18T06:30:00Z");

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: NOW, useValue: () => FIXED_NOW },
        ],
    });
    return { catalogs: TestBed.inject(PreferenceCatalogs), http: TestBed.inject(HttpTestingController) };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("PreferenceCatalogs", () => {
    it("pide una sola pareja de peticiones aunque se llame dos veces", async () => {
        const { catalogs, http } = setup();
        catalogs.ensure();
        catalogs.ensure();
        expect(catalogs.currencies().status).toBe("loading");
        http.expectOne("/api/v1/monedas").flush({ data: CURRENCIES });
        http.expectOne("/api/v1/locales").flush({ data: LOCALES });
        http.expectOne("/api/v1/zonas-horarias").flush({ data: ZONES });
        await tick();
        catalogs.ensure();
        http.verify();
        expect(catalogs.currencies().status).toBe("ready");
        expect(catalogs.locales().status).toBe("ready");
    });

    it("ofrece las 15 monedas y los 7 locales con etiquetas en español", async () => {
        const { catalogs, http } = setup();
        catalogs.ensure();
        http.expectOne("/api/v1/monedas").flush({ data: CURRENCIES });
        http.expectOne("/api/v1/locales").flush({ data: LOCALES });
        http.expectOne("/api/v1/zonas-horarias").flush({ data: ZONES });
        await tick();
        const currencies = catalogs.currencies().items;
        const locales = catalogs.locales().items;
        expect(currencies).toHaveLength(15);
        expect(locales).toHaveLength(7);
        const label = (code: string) => currencies.find((option) => option.value === code)?.label;
        expect(label("MXN")).toBe("MXN · peso mexicano");
        expect(label("USD")).toBe("USD · dólar estadounidense");
        expect(label("COP")).toBe("COP · peso colombiano");
        const locale = (code: string) => locales.find((option) => option.value === code)?.label;
        expect(locale("es-MX")).toBe("español de México");
        expect(locale("en-US")).toBe("inglés estadounidense");
    });

    it("cae al nombre del backend cuando DisplayNames no resuelve el código", () => {
        const names = vi
            .spyOn(Intl, "DisplayNames")
            .mockImplementation(() => ({ of: (code: string) => code }) as unknown as Intl.DisplayNames);
        expect(currencyLabel("MXN", "Mexican Peso")).toBe("MXN · Mexican Peso");
        expect(localeLabel("es-MX", "Spanish (Mexico)")).toBe("Spanish (Mexico)");
        names.mockImplementation(() => {
            throw new RangeError("x");
        });
        expect(currencyLabel("MXN", "Mexican Peso")).toBe("MXN · Mexican Peso");
        names.mockRestore();
    });

    it("reintenta solo el catálogo que falló", async () => {
        const { catalogs, http } = setup();
        catalogs.ensure();
        http.expectOne("/api/v1/monedas").flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "x" },
        );
        http.expectOne("/api/v1/locales").flush({ data: LOCALES });
        http.expectOne("/api/v1/zonas-horarias").flush({ data: ZONES });
        await tick();
        expect(catalogs.currencies().status).toBe("error");
        expect(catalogs.locales().status).toBe("ready");
        catalogs.retry("currencies");
        catalogs.retry("locales");
        http.expectOne("/api/v1/monedas").flush({ data: CURRENCIES });
        await tick();
        http.verify();
        expect(catalogs.currencies().status).toBe("ready");
    });

    it("filtra una moneda con minorUnits distinto de 2", async () => {
        const { catalogs, http } = setup();
        catalogs.ensure();
        http.expectOne("/api/v1/monedas").flush({
            data: [...CURRENCIES.slice(0, 2), { code: "KWD", name: "Kuwaiti Dinar", minorUnits: 3 }],
        });
        http.expectOne("/api/v1/locales").flush({ data: LOCALES });
        http.expectOne("/api/v1/zonas-horarias").flush({ data: ZONES });
        await tick();
        expect(catalogs.currencies().items.map((option) => option.value)).toEqual(["ARS", "AUD"]);
    });

    it("clear vacía los catálogos y descarta respuestas tardías", async () => {
        const { catalogs, http } = setup();
        catalogs.ensure();
        catalogs.clear();
        http.expectOne("/api/v1/monedas").flush({ data: CURRENCIES });
        http.expectOne("/api/v1/locales").flush({ data: LOCALES });
        http.expectOne("/api/v1/zonas-horarias").flush({ data: ZONES });
        await tick();
        expect(catalogs.currencies().status).toBe("idle");
        expect(catalogs.currencies().items).toEqual([]);
        catalogs.ensure();
        http.expectOne("/api/v1/monedas");
        http.expectOne("/api/v1/locales");
        http.expectOne("/api/v1/zonas-horarias");
    });

    it("ensure con una lista de tipos pide solo esos", () => {
        const { catalogs, http } = setup();
        catalogs.ensure(["timeZones"]);
        http.expectOne("/api/v1/zonas-horarias");
        http.verify();
        expect(catalogs.currencies().status).toBe("idle");
        expect(catalogs.timeZones().status).toBe("loading");
    });

    it("zonas horarias: pasa de idle a loading a ready con ciudad, desfase y región", async () => {
        const { catalogs, http } = setup();
        expect(catalogs.timeZones().status).toBe("idle");
        catalogs.ensure(["timeZones"]);
        expect(catalogs.timeZones().status).toBe("loading");
        http.expectOne("/api/v1/zonas-horarias").flush({ data: ZONES });
        await tick();
        expect(catalogs.timeZones().status).toBe("ready");
        expect(catalogs.timeZones().items.map((option) => [option.value, option.label, option.group])).toEqual([
            ["America/Mazatlan", "Mazatlan · UTC\u221207:00", "América"],
            ["America/Mexico_City", "Mexico City · UTC\u221206:00", "América"],
            ["Asia/Kolkata", "Kolkata · UTC+05:30", "Asia"],
            ["UTC", "UTC", "UTC"],
        ]);
    });

    it("zonas horarias: error, reintento y respuesta vacía lista sin ítems", async () => {
        const { catalogs, http } = setup();
        catalogs.ensure(["timeZones"]);
        http.expectOne("/api/v1/zonas-horarias").flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "x" },
        );
        await tick();
        expect(catalogs.timeZones().status).toBe("error");
        catalogs.retry("timeZones");
        expect(catalogs.timeZones().status).toBe("loading");
        http.expectOne("/api/v1/zonas-horarias").flush({ data: [] });
        await tick();
        expect(catalogs.timeZones().status).toBe("ready");
        expect(catalogs.timeZones().items).toEqual([]);
    });

    it("clear vacía también las zonas horarias", async () => {
        const { catalogs, http } = setup();
        catalogs.ensure(["timeZones"]);
        http.expectOne("/api/v1/zonas-horarias").flush({ data: ZONES });
        await tick();
        catalogs.clear();
        expect(catalogs.timeZones()).toEqual({ status: "idle", items: [] });
    });
});

describe("withCurrentOption", () => {
    const options = [{ value: "MXN", label: "MXN · peso mexicano" }];

    it("deja la lista igual cuando el valor está en el catálogo", () => {
        expect(withCurrentOption(options, "MXN", (code) => `${code} (ya no disponible)`)).toBe(options);
    });

    it("antepone «<código> (ya no disponible)» cuando falta", () => {
        const result = withCurrentOption(options, "XAF", (code) => `${code} (ya no disponible)`);
        expect(result[0]).toEqual({ value: "XAF", label: "XAF (ya no disponible)" });
        expect(result).toHaveLength(2);
    });
});
