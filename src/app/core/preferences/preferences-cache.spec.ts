import { TestBed } from "@angular/core/testing";
import { PREFERENCES_KEY, PREFERENCES_STORAGE, PreferencesCache } from "./preferences-cache";

class FakeStorage {
    readonly data = new Map<string, string>();
    getItem(key: string): string | null {
        return this.data.get(key) ?? null;
    }
    setItem(key: string, value: string): void {
        this.data.set(key, value);
    }
    removeItem(key: string): void {
        this.data.delete(key);
    }
}

const THROWING = {
    getItem() {
        throw new Error("denegado");
    },
    setItem() {
        throw new Error("cuota");
    },
    removeItem() {
        throw new Error("denegado");
    },
} as unknown as Storage;

function setup(storage: Storage | FakeStorage | null) {
    TestBed.configureTestingModule({ providers: [{ provide: PREFERENCES_STORAGE, useValue: storage }] });
    return TestBed.inject(PreferencesCache);
}

describe("PreferencesCache", () => {
    it("guarda usuario, moneda y locale bajo zx.prefs y los lee de vuelta", () => {
        const storage = new FakeStorage();
        const cache = setup(storage);
        cache.write("u1", { currency: "USD", locale: "en-US", timeZone: "America/Mazatlan" });
        expect(PREFERENCES_KEY).toBe("zx.prefs");
        expect(JSON.parse(storage.data.get("zx.prefs") ?? "")).toEqual({
            userId: "u1",
            currency: "USD",
            locale: "en-US",
            timeZone: "America/Mazatlan",
        });
        expect(cache.read("u1")).toEqual({ currency: "USD", locale: "en-US", timeZone: "America/Mazatlan" });
    });

    it("un registro anterior sin zona sigue siendo válido y da la zona por defecto", () => {
        const storage = new FakeStorage();
        storage.data.set("zx.prefs", JSON.stringify({ userId: "u1", currency: "USD", locale: "en-US" }));
        expect(setup(storage).read("u1")).toEqual({
            currency: "USD",
            locale: "en-US",
            timeZone: "America/Mexico_City",
        });
    });

    it("una zona inválida en el registro cae al defecto sin descartar moneda ni locale", () => {
        const storage = new FakeStorage();
        storage.data.set(
            "zx.prefs",
            JSON.stringify({ userId: "u1", currency: "USD", locale: "en-US", timeZone: "Marte/Olympus" }),
        );
        expect(setup(storage).read("u1")?.timeZone).toBe("America/Mexico_City");
    });

    it("guarda el tema y la paleta confirmados y descarta los que no reconoce", () => {
        const storage = new FakeStorage();
        const cache = setup(storage);
        const format = { currency: "USD", locale: "en-US", timeZone: "America/Mazatlan" };
        cache.write("u1", { ...format, theme: "SYSTEM", palette: "marino" });
        expect(cache.read("u1")).toEqual({ ...format, theme: "SYSTEM", palette: "marino" });
        storage.data.set("zx.prefs", JSON.stringify({ userId: "u1", ...format, theme: "NOPE", palette: "bbva" }));
        expect(cache.read("u1")).toEqual(format);
    });

    it("ignora la caché de otro usuario", () => {
        const storage = new FakeStorage();
        const cache = setup(storage);
        cache.write("u1", { currency: "USD", locale: "en-US", timeZone: "America/Mazatlan" });
        expect(cache.read("u2")).toBeNull();
    });

    it.each([
        "{roto",
        "null",
        "[]",
        '"x"',
        "",
        JSON.stringify({ userId: "u1", currency: "XXX", locale: "en-US" }),
        JSON.stringify({ userId: "u1", currency: "USD", locale: "zz-ZZ" }),
        JSON.stringify({ userId: "u1", currency: "USD" }),
    ])("ignora un valor corrupto o inválido (%s)", (raw) => {
        const storage = new FakeStorage();
        storage.data.set("zx.prefs", raw);
        expect(setup(storage).read("u1")).toBeNull();
    });

    it("clear borra la clave", () => {
        const storage = new FakeStorage();
        const cache = setup(storage);
        cache.write("u1", { currency: "USD", locale: "en-US", timeZone: "America/Mazatlan" });
        cache.clear();
        expect(storage.data.has("zx.prefs")).toBe(false);
    });

    it("un almacenamiento que lanza o no existe no produce errores", () => {
        for (const storage of [THROWING, null]) {
            TestBed.resetTestingModule();
            const cache = setup(storage);
            expect(() => {
                cache.write("u1", { currency: "USD", locale: "en-US", timeZone: "America/Mazatlan" });
                cache.clear();
            }).not.toThrow();
            expect(cache.read("u1")).toBeNull();
        }
    });
});
