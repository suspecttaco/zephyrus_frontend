import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { GOOGLE_AVAILABLE_KEY, GoogleProviders } from "./google-providers";
import { HINT_STORAGE } from "./session-hint";

const URL = "/api/v1/auth/providers";

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: HINT_STORAGE, useValue: localStorage },
        ],
    });
    return { google: TestBed.inject(GoogleProviders), http: TestBed.inject(HttpTestingController) };
}

beforeEach(() => {
    localStorage.clear();
});

describe("GoogleProviders", () => {
    it("sin recuerdo no está disponible hasta que el servidor responde google: true, y lo recuerda", async () => {
        const { google, http } = setup();
        expect(google.available()).toBe(false);
        const done = google.load();
        http.expectOne(URL).flush({ google: true });
        await done;
        expect(google.available()).toBe(true);
        expect(localStorage.getItem(GOOGLE_AVAILABLE_KEY)).toBe("1");
    });

    it("parte del valor recordado y la respuesta lo corrige", async () => {
        localStorage.setItem(GOOGLE_AVAILABLE_KEY, "1");
        const { google, http } = setup();
        expect(google.available()).toBe(true);
        const done = google.load();
        http.expectOne(URL).flush({ google: false });
        await done;
        expect(google.available()).toBe(false);
        expect(localStorage.getItem(GOOGLE_AVAILABLE_KEY)).toBe("0");
    });

    it("un 404 lo apaga aunque se recordara encendido", async () => {
        localStorage.setItem(GOOGLE_AVAILABLE_KEY, "1");
        const { google, http } = setup();
        const done = google.load();
        http.expectOne(URL).flush(null, { status: 404, statusText: "Not Found" });
        await done;
        expect(google.available()).toBe(false);
    });

    it("confirmar espera a una respuesta de esta sesión aunque haya recuerdo, y después no repite", async () => {
        localStorage.setItem(GOOGLE_AVAILABLE_KEY, "1");
        const { google, http } = setup();
        const confirmed = google.confirm();
        http.expectOne(URL).flush({ google: false });
        expect(await confirmed).toBe(false);
        expect(await google.confirm()).toBe(false);
        http.expectNone(URL);
    });

    it.each([
        [null, false],
        ["1", true],
    ])("un error del servidor conserva lo recordado (%s)", async (stored, expected) => {
        if (stored) {
            localStorage.setItem(GOOGLE_AVAILABLE_KEY, stored);
        }
        const { google, http } = setup();
        const done = google.load();
        http.expectOne(URL).flush(null, { status: 503, statusText: "Unavailable" });
        await done;
        expect(google.available()).toBe(expected);
    });
});
