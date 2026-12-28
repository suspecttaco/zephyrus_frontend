import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { fakeAuth, problem, USER } from "@app/shared/account/account-testing";
import { WITH_PASSWORD, WITHOUT_PASSWORD } from "@app/testing/auth-methods";
import { AuthMethodsStore } from "./auth-methods";
import { AuthService } from "./auth.service";

const URL = "/api/v1/auth/methods";

function setup() {
    const auth = fakeAuth();
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
        ],
    });
    return { store: TestBed.inject(AuthMethodsStore), http: TestBed.inject(HttpTestingController), auth };
}

describe("AuthMethodsStore", () => {
    it("carga una sola vez a la vez y conserva lo leído mientras vuelve a leer", async () => {
        const { store, http } = setup();
        expect(store.methods()).toBeNull();
        const first = store.load();
        void store.load();
        http.expectOne(URL).flush(WITHOUT_PASSWORD);
        await first;
        expect(store.methods()).toEqual(WITHOUT_PASSWORD);
        const again = store.load();
        expect(store.methods()).toEqual(WITHOUT_PASSWORD);
        http.expectOne(URL).flush(WITH_PASSWORD);
        await again;
        expect(store.methods()).toEqual(WITH_PASSWORD);
    });

    it("un fallo sin lectura previa queda como error y reintentar lo limpia", async () => {
        const { store, http } = setup();
        const failed = store.load();
        const { body, init } = problem(500, "internal_server_error");
        http.expectOne(URL).flush(body, init);
        await failed;
        expect(store.methods()).toBeNull();
        expect(store.error()).not.toBeNull();
        const retry = store.load();
        expect(store.error()).toBeNull();
        http.expectOne(URL).flush(WITH_PASSWORD);
        await retry;
        expect(store.methods()).toEqual(WITH_PASSWORD);
    });

    it("al guardar la contraseña cambia al momento y vuelve a leer, ignorando la lectura anterior", async () => {
        const { store, http } = setup();
        const first = store.load();
        http.expectOne(URL).flush(WITHOUT_PASSWORD);
        await first;
        void store.load();
        const stale = http.expectOne(URL);
        store.passwordSaved();
        expect(store.methods()?.hasPassword).toBe(true);
        stale.flush(WITHOUT_PASSWORD);
        await Promise.resolve();
        expect(store.methods()?.hasPassword).toBe(true);
        http.expectOne(URL).flush(WITH_PASSWORD);
    });

    it("se descarta al cerrar la sesión y no se muestra a otra cuenta", async () => {
        const { store, http, auth } = setup();
        const first = store.load();
        http.expectOne(URL).flush(WITH_PASSWORD);
        await first;
        auth.user.set({ ...USER, id: "otra" });
        expect(store.methods()).toBeNull();
        auth.user.set(null);
        TestBed.tick();
        auth.user.set(USER);
        expect(store.methods()).toBeNull();
    });

    it("al desvincular quita Google al momento y vuelve a leer", async () => {
        const { store, http } = setup();
        const first = store.load();
        http.expectOne(URL).flush(WITHOUT_PASSWORD);
        await first;
        store.googleUnlinked();
        expect(store.methods()?.google).toBeNull();
        http.expectOne(URL).flush(WITH_PASSWORD);
    });

    it("refrescar descarta la lectura en marcha, que es anterior al cambio", async () => {
        const { store, http } = setup();
        void store.load();
        const stale = http.expectOne(URL);
        const fresh = store.refresh();
        http.expectOne(URL).flush(WITHOUT_PASSWORD);
        await fresh;
        stale.flush(WITH_PASSWORD);
        await Promise.resolve();
        expect(store.methods()).toEqual(WITHOUT_PASSWORD);
    });

    it("sin sesión no pide nada", async () => {
        const { store, http, auth } = setup();
        auth.user.set(null);
        await store.load();
        http.expectNone(URL);
    });
});
