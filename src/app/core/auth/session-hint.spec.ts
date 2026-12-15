import { DOCUMENT } from "@angular/common";
import { TestBed } from "@angular/core/testing";
import { HINT_KEY, HINT_STORAGE, LIVE_COOKIE, SessionHint } from "./session-hint";

function clearCookies() {
    for (const part of document.cookie.split(";")) {
        const name = part.split("=")[0]?.trim();
        if (name) {
            document.cookie = `${name}=; Path=/; Max-Age=0`;
        }
    }
}

function setup(storage: Storage | null = localStorage) {
    TestBed.configureTestingModule({ providers: [{ provide: HINT_STORAGE, useValue: storage }] });
    return TestBed.inject(SessionHint);
}

function throwingStorage(): Storage {
    const fail = () => {
        throw new Error("blocked");
    };
    return { getItem: fail, setItem: fail, removeItem: fail } as unknown as Storage;
}

describe("SessionHint", () => {
    beforeEach(() => {
        localStorage.clear();
        clearCookies();
    });

    it("sin marcador devuelve null", () => {
        expect(setup().read()).toBeNull();
    });

    it.each(["remember", "browser"] as const)("escribe y lee el modo %s con la clave exacta", (mode) => {
        const hint = setup();
        hint.write(mode);
        expect(localStorage.getItem(HINT_KEY)).toBe(mode);
        expect(HINT_KEY).toBe("zx.refresh-hint");
        expect(hint.read()).toBe(mode);
    });

    it.each(["", "Remember", "true", '"remember"', "browser "])(
        "un valor inválido %j se descarta y se borra",
        (raw) => {
            localStorage.setItem(HINT_KEY, raw);
            const hint = setup();
            expect(hint.read()).toBeNull();
            expect(localStorage.getItem(HINT_KEY)).toBeNull();
        },
    );

    it("el modo browser marca el navegador como vivo y remember no lo hace", () => {
        const hint = setup();
        hint.write("remember");
        expect(hint.browserAlive()).toBe(false);
        hint.write("browser");
        expect(hint.browserAlive()).toBe(true);
        expect(document.cookie).toContain(`${LIVE_COOKIE}=1`);
    });

    it("browserAlive busca el nombre exacto, sin coincidencias parciales", () => {
        const hint = setup();
        document.cookie = "zx_live2=1; Path=/";
        document.cookie = "x_zx_live=1; Path=/";
        document.cookie = "zx_live=0; Path=/";
        expect(hint.browserAlive()).toBe(false);
        document.cookie = "zx_live=1; Path=/";
        expect(hint.browserAlive()).toBe(true);
    });

    it("clear borra el marcador, la cookie zx_live y la copia en memoria", () => {
        const hint = setup();
        hint.write("browser");
        hint.clear();
        expect(localStorage.getItem(HINT_KEY)).toBeNull();
        expect(hint.browserAlive()).toBe(false);
        expect(hint.read()).toBeNull();
    });

    it("markBrowserAlive vuelve a fijar la cookie sin tocar el marcador", () => {
        const hint = setup();
        hint.markBrowserAlive();
        expect(hint.browserAlive()).toBe(true);
        expect(localStorage.getItem(HINT_KEY)).toBeNull();
    });

    it("con localStorage que lanza usa la memoria y no rechaza", () => {
        const hint = setup(throwingStorage());
        expect(() => {
            hint.write("remember");
        }).not.toThrow();
        expect(hint.read()).toBe("remember");
        hint.clear();
        expect(hint.read()).toBeNull();
    });

    it("sin almacenamiento (null) conserva el modo en memoria", () => {
        const hint = setup(null);
        hint.write("browser");
        expect(hint.read()).toBe("browser");
    });

    describe("atributos de la cookie", () => {
        function withDocument(protocol: string) {
            const writes: string[] = [];
            const fake = {
                location: { protocol },
                get cookie() {
                    return "";
                },
                set cookie(value: string) {
                    writes.push(value);
                },
            };
            TestBed.configureTestingModule({
                providers: [
                    { provide: HINT_STORAGE, useValue: localStorage },
                    { provide: DOCUMENT, useValue: fake },
                ],
            });
            return { hint: TestBed.inject(SessionHint), writes };
        }

        it("bajo https lleva Secure, SameSite=Strict, Path=/ y no lleva Max-Age", () => {
            const { hint, writes } = withDocument("https:");
            hint.markBrowserAlive();
            expect(writes).toEqual(["zx_live=1; Path=/; SameSite=Strict; Secure"]);
        });

        it("bajo http no lleva Secure", () => {
            const { hint, writes } = withDocument("http:");
            hint.markBrowserAlive();
            expect(writes).toEqual(["zx_live=1; Path=/; SameSite=Strict"]);
            expect(writes[0]).not.toContain("Max-Age");
        });
    });
});
