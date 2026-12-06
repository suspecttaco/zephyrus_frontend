import { TestBed } from "@angular/core/testing";
import { SESSION_STORAGE_KEY, SessionStore, STORAGE } from "./session-store";

const TOKEN = "aaa.bbb.ccc";

function setup(storage: Storage | null) {
    TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: storage }] });
    return TestBed.inject(SessionStore);
}

function throwingStorage(): Storage {
    const fail = () => {
        throw new DOMException("denied", "SecurityError");
    };
    return { getItem: fail, setItem: fail, removeItem: fail, clear: fail, key: fail, length: 0 };
}

describe("SessionStore", () => {
    beforeEach(() => {
        sessionStorage.clear();
    });

    it("guarda y lee { accessToken, expiresAt } en la clave zx.session", () => {
        const store = setup(sessionStorage);
        store.write({ accessToken: TOKEN, expiresAt: 123 });
        expect(JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY) ?? "null")).toEqual({
            accessToken: TOKEN,
            expiresAt: 123,
        });
        expect(store.read()).toEqual({ accessToken: TOKEN, expiresAt: 123 });
        expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    });

    it("sin datos devuelve null", () => {
        expect(setup(sessionStorage).read()).toBeNull();
    });

    it("clear borra", () => {
        const store = setup(sessionStorage);
        store.write({ accessToken: TOKEN, expiresAt: 1 });
        store.clear();
        expect(store.read()).toBeNull();
        expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    });

    it.each([
        ["JSON roto", "{no es json"],
        ["no es objeto", "42"],
        ["null", "null"],
        ["token sin tres segmentos", JSON.stringify({ accessToken: "aaa.bbb", expiresAt: 1 })],
        ["token con caracteres ajenos", JSON.stringify({ accessToken: "aa a.bbb.ccc", expiresAt: 1 })],
        ["token de más de 2 KiB", JSON.stringify({ accessToken: `a.b.${"c".repeat(2048)}`, expiresAt: 1 })],
        ["expiresAt no numérico", JSON.stringify({ accessToken: TOKEN, expiresAt: "1" })],
        ["expiresAt infinito", '{"accessToken":"aaa.bbb.ccc","expiresAt":1e999}'],
        ["token no es cadena", JSON.stringify({ accessToken: 5, expiresAt: 1 })],
    ])("borra y descarta lo ilegible: %s", (_name, raw) => {
        sessionStorage.setItem(SESSION_STORAGE_KEY, raw);
        const store = setup(sessionStorage);
        expect(store.read()).toBeNull();
        expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    });

    it("con un Storage que lanza guarda solo en memoria y no falla", () => {
        const store = setup(throwingStorage());
        expect(store.read()).toBeNull();
        store.write({ accessToken: TOKEN, expiresAt: 5 });
        expect(store.read()).toEqual({ accessToken: TOKEN, expiresAt: 5 });
        store.clear();
        expect(store.read()).toBeNull();
    });

    it("sin almacenamiento disponible funciona en memoria", () => {
        const store = setup(null);
        store.write({ accessToken: TOKEN, expiresAt: 9 });
        expect(store.read()).toEqual({ accessToken: TOKEN, expiresAt: 9 });
    });
});
