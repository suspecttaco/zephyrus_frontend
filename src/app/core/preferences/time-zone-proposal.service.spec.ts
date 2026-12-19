import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService, type SessionUser } from "@app/core/auth";
import { PREFERENCES_STORAGE } from "./preferences-cache";
import { PreferenceCatalogs, type CatalogState } from "./preference-catalogs";
import { PreferencesService, type PreferencesStatus, type SaveResult } from "./preferences.service";
import { TIME_ZONE_PROMPT_KEY } from "./time-zone-model";
import { BROWSER_TIME_ZONE, TimeZoneProposal } from "./time-zone-proposal.service";

const USER = { id: "u1" } as SessionUser;
const CATALOG: CatalogState = {
    status: "ready",
    items: [
        { value: "America/Mazatlan", label: "Mazatlan" },
        { value: "America/Mexico_City", label: "Mexico City" },
    ],
};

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

function setup(
    options: {
        browser?: string | null;
        zone?: string;
        status?: PreferencesStatus;
        catalog?: CatalogState;
        user?: SessionUser | null;
        storage?: FakeStorage | null;
        save?: SaveResult;
    } = {},
) {
    const user = signal<SessionUser | null>(options.user === undefined ? USER : options.user);
    const status = signal<PreferencesStatus>(options.status ?? "ready");
    const confirmed = signal({ timeZone: options.zone ?? "America/Mexico_City" });
    const catalog = signal<CatalogState>(options.catalog ?? CATALOG);
    const storage = options.storage === undefined ? new FakeStorage() : options.storage;
    const saveFormat = vi.fn((change: { timeZone?: string | null }): Promise<SaveResult> => {
        const result = options.save ?? { ok: true };
        if (result.ok && typeof change.timeZone === "string") {
            confirmed.set({ timeZone: change.timeZone });
        }
        return Promise.resolve(result);
    });
    TestBed.configureTestingModule({
        providers: [
            { provide: AuthService, useValue: { user } },
            { provide: PreferencesService, useValue: { status, confirmed, saveFormat } },
            { provide: PreferenceCatalogs, useValue: { timeZones: catalog } },
            {
                provide: BROWSER_TIME_ZONE,
                useValue: options.browser === undefined ? "America/Mazatlan" : options.browser,
            },
            { provide: PREFERENCES_STORAGE, useValue: storage },
        ],
    });
    return { service: TestBed.inject(TimeZoneProposal), user, status, catalog, storage, saveFormat };
}

describe("TimeZoneProposal", () => {
    it("propone la zona del navegador con el defecto efectivo, preferencias listas y catálogo listo", () => {
        expect(setup().service.proposal()).toBe("America/Mazatlan");
    });

    it.each([
        ["la carga de preferencias falló", { status: "failed" as const }],
        ["las preferencias aún cargan", { status: "loading" as const }],
        ["el catálogo falló", { catalog: { status: "error", items: [] } satisfies CatalogState }],
        ["el catálogo aún carga", { catalog: { status: "loading", items: [] } satisfies CatalogState }],
        ["no hay sesión", { user: null }],
        ["la zona efectiva no es el defecto", { zone: "Asia/Kolkata" }],
        ["el navegador está en la zona efectiva", { browser: "America/Mexico_City" }],
        ["el navegador está fuera del catálogo", { browser: "Etc/GMT+7" }],
        ["no hay zona de navegador", { browser: null }],
    ])("no propone si %s", (_name, options) => {
        expect(setup(options).service.proposal()).toBeNull();
    });

    it("candidate no espera al catálogo: sirve para decidir si pedirlo", () => {
        const { service } = setup({ catalog: { status: "idle", items: [] } });
        expect(service.candidate()).toBe("America/Mazatlan");
        expect(service.proposal()).toBeNull();
    });

    it("accept envía { timeZone }, y al confirmarse la propuesta desaparece", async () => {
        const { service, saveFormat } = setup();
        await service.accept();
        expect(saveFormat).toHaveBeenCalledWith({ timeZone: "America/Mazatlan" });
        expect(service.failed()).toBe(false);
        expect(service.proposal()).toBeNull();
    });

    it("un error al guardar deja la propuesta y marca failed; un reintento exitoso lo limpia", async () => {
        const { service, saveFormat } = setup({ save: { ok: false, error: new Error("x") } });
        await service.accept();
        expect(service.failed()).toBe(true);
        expect(service.proposal()).toBe("America/Mazatlan");
        saveFormat.mockResolvedValueOnce({ ok: true });
        await service.accept();
        expect(service.failed()).toBe(false);
    });

    it("dismiss guarda zx.tz-prompt por usuario y zona y no vuelve a proponer tras recrear el servicio", () => {
        const first = setup();
        first.service.dismiss();
        expect(first.service.proposal()).toBeNull();
        expect(JSON.parse(first.storage?.data.get(TIME_ZONE_PROMPT_KEY) ?? "")).toEqual({
            userId: "u1",
            zones: ["America/Mazatlan"],
        });
        const raw = first.storage?.data.get(TIME_ZONE_PROMPT_KEY) ?? "";
        TestBed.resetTestingModule();
        const second = setup();
        second.storage?.data.set(TIME_ZONE_PROMPT_KEY, raw);
        expect(TestBed.inject(TimeZoneProposal).proposal()).toBeNull();
        expect(second.service.proposal()).toBeNull();
    });

    it("el rechazo de otro usuario no afecta a este", () => {
        const { service, storage } = setup();
        storage?.data.set(TIME_ZONE_PROMPT_KEY, JSON.stringify({ userId: "u2", zones: ["America/Mazatlan"] }));
        expect(service.proposal()).toBe("America/Mazatlan");
    });

    it("sin almacenamiento descartar funciona durante la sesión de página y no falla", () => {
        const { service } = setup({ storage: null });
        expect(() => {
            service.dismiss();
        }).not.toThrow();
        expect(service.proposal()).toBeNull();
    });

    it("sin propuesta accept y dismiss no hacen nada", async () => {
        const { service, saveFormat } = setup({ browser: "America/Mexico_City" });
        await service.accept();
        service.dismiss();
        expect(saveFormat).not.toHaveBeenCalled();
    });
});
