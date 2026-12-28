import { provideHttpClient } from "@angular/common/http";
import { TestBed } from "@angular/core/testing";
import { ServerWake } from "@app/core/connection";
import { EXTERNAL_NAVIGATION } from "./external-navigation";
import { GoogleProviders } from "./google-providers";
import { GOOGLE_FLOW_KEY, GoogleSignIn } from "./google-sign-in";
import { HINT_KEY, HINT_STORAGE } from "./session-hint";
import { STORAGE } from "./session-store";

function setup(awake = true, available = true) {
    const navigate = vi.fn();
    const ensureAwake = vi.fn(() => Promise.resolve(awake));
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(),
            { provide: GoogleProviders, useValue: { confirm: () => Promise.resolve(available) } },
            { provide: ServerWake, useValue: { ensureAwake } },
            { provide: EXTERNAL_NAVIGATION, useValue: navigate },
            { provide: HINT_STORAGE, useValue: localStorage },
            { provide: STORAGE, useValue: sessionStorage },
        ],
    });
    return { google: TestBed.inject(GoogleSignIn), navigate, ensureAwake };
}

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
});

describe("GoogleSignIn", () => {
    it("con Google desactivado desde la última visita no sale de la página ni toca la sesión", async () => {
        localStorage.setItem(HINT_KEY, "remember");
        const { google, navigate } = setup(true, false);
        expect(await google.start({ remember: true, retorno: null, modo: "login" })).toBe(true);
        expect(navigate).not.toHaveBeenCalled();
        expect(localStorage.getItem(HINT_KEY)).toBe("remember");
        expect(sessionStorage.getItem(GOOGLE_FLOW_KEY)).toBeNull();
    });

    it("despierta el servidor, guarda el flujo, borra el marcador y navega a la API", async () => {
        localStorage.setItem(HINT_KEY, "remember");
        const { google, navigate, ensureAwake } = setup();
        expect(await google.start({ remember: true, retorno: "/cuentas?x=1", modo: "register" })).toBe(true);
        expect(ensureAwake).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem(HINT_KEY)).toBeNull();
        expect(google.read()).toEqual({ remember: true, retorno: "/cuentas?x=1", modo: "register" });
        expect(navigate).toHaveBeenCalledWith("/api/v1/auth/google/start");
    });

    it.each(["https://otro.test/x", "//otro.test", "/acceso/google", "javascript:alert(1)"])(
        "no guarda un retorno peligroso (%s)",
        async (retorno) => {
            const { google } = setup();
            await google.start({ remember: false, retorno, modo: "login" });
            expect(google.read().retorno).toBeNull();
        },
    );

    it("si el servidor no despierta no toca nada ni sale de la página", async () => {
        localStorage.setItem(HINT_KEY, "remember");
        const { google, navigate } = setup(false);
        expect(await google.start({ remember: true, retorno: null, modo: "login" })).toBe(false);
        expect(navigate).not.toHaveBeenCalled();
        expect(localStorage.getItem(HINT_KEY)).toBe("remember");
        expect(sessionStorage.getItem(GOOGLE_FLOW_KEY)).toBeNull();
    });

    it("si la vista ya no existe no navega", async () => {
        const { google, navigate } = setup();
        await google.start({ remember: true, retorno: null, modo: "login" }, () => false);
        expect(navigate).not.toHaveBeenCalled();
    });

    it.each([
        ["sin datos", null],
        ["ilegibles", "{"],
        ["manipulados", JSON.stringify({ remember: "sí", retorno: "https://otro.test", modo: "x" })],
    ])("%s: sin «mantener sesión», a Inicio e «Iniciar sesión»", (_name, raw) => {
        if (raw !== null) {
            sessionStorage.setItem(GOOGLE_FLOW_KEY, raw);
        }
        expect(setup().google.read()).toEqual({ remember: false, retorno: null, modo: "login" });
    });

    it("clear borra el flujo", async () => {
        const { google } = setup();
        await google.start({ remember: true, retorno: null, modo: "login" });
        google.clear();
        expect(sessionStorage.getItem(GOOGLE_FLOW_KEY)).toBeNull();
    });
});
