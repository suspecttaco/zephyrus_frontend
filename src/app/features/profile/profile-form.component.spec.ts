import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type SessionUser } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { ProfileFormComponent } from "./profile-form.component";
import { queryButton, queryInput } from "@app/testing/dom";

const USER: SessionUser = {
    id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11",
    email: "ana@example.com",
    name: "Ana López",
    role: "MEMBER",
    createdAt: "2026-12-05T00:00:00.000Z",
};

const URL = `/api/v1/usuarios/${USER.id}`;

function setup() {
    const user = signal<SessionUser | null>(USER);
    const auth = {
        user,
        updateUser: vi.fn((next: SessionUser) => {
            user.set(next);
        }),
    };
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
        ],
    });
    const fixture = TestBed.createComponent(ProfileFormComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        auth,
        el,
        http: TestBed.inject(HttpTestingController),
        toasts: TestBed.inject(ToastService),
        ui: ui(fixture, el),
    };
}

function ui(fixture: ComponentFixture<ProfileFormComponent>, el: HTMLElement) {
    const inputs = () => ({
        name: queryInput(el, "input[autocomplete='name']"),
        email: queryInput(el, "input[autocomplete='email']"),
    });
    return {
        inputs,
        button: () => queryButton(el, "button[type='submit']"),
        alerts: () => [...el.querySelectorAll("zx-alert")],
        type(field: "name" | "email", value: string) {
            const input = inputs()[field];
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        async submit() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
        errorsFor(field: "name" | "email") {
            const describedBy = inputs()[field].getAttribute("aria-describedby");
            const list = describedBy ? el.querySelector<HTMLElement>(`ul[id="${describedBy}"]`) : null;
            return list ? [...list.querySelectorAll("li")].map((li) => li.textContent.replace("error", "").trim()) : [];
        },
    };
}

async function settle(fixture: ComponentFixture<ProfileFormComponent>) {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

function fail(
    http: HttpTestingController,
    status: number,
    code: string,
    details: { field: string; message: string }[] = [],
) {
    http.expectOne(URL).flush({ error: { code, message: "x", details } }, { status, statusText: "err" });
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("ProfileFormComponent", () => {
    it("muestra los valores actuales, autocompletados name y email y «Guardar cambios» inactivo sin cambios", () => {
        const { ui } = setup();
        expect(ui.inputs().name.value).toBe("Ana López");
        expect(ui.inputs().email.value).toBe("ana@example.com");
        expect(ui.inputs().email.type).toBe("email");
        expect(ui.button().textContent.trim()).toBe("Guardar cambios");
        expect(ui.button().getAttribute("aria-disabled")).toBe("true");
    });

    it("sin cambios, enviar no llama a la API", async () => {
        const { http, ui } = setup();
        await ui.submit();
        http.expectNone(URL);
    });

    it("al cambiar un campo el botón se activa y si se revierte vuelve a quedar inactivo", () => {
        const { ui } = setup();
        ui.type("name", "Ana M.");
        expect(ui.button().hasAttribute("aria-disabled")).toBe(false);
        ui.type("name", "Ana López");
        expect(ui.button().getAttribute("aria-disabled")).toBe("true");
    });

    it("solo cambia el nombre: el cuerpo lleva solo name", async () => {
        const { http, ui } = setup();
        ui.type("name", "Ana María");
        await ui.submit();
        const req = http.expectOne(URL);
        expect(req.request.method).toBe("PATCH");
        expect(req.request.body).toEqual({ name: "Ana María" });
        req.flush({ ...USER, name: "Ana María" });
    });

    it("solo cambia el correo: el cuerpo lleva solo email", async () => {
        const { http, ui } = setup();
        ui.type("email", "nuevo@example.com");
        await ui.submit();
        const req = http.expectOne(URL);
        expect(req.request.body).toEqual({ email: "nuevo@example.com" });
        req.flush({ ...USER, email: "nuevo@example.com" });
    });

    it("cambian ambos: el cuerpo lleva name y email", async () => {
        const { http, ui } = setup();
        ui.type("name", "Otra");
        ui.type("email", "otra@example.com");
        await ui.submit();
        const req = http.expectOne(URL);
        expect(req.request.body).toEqual({ name: "Otra", email: "otra@example.com" });
        req.flush({ ...USER, name: "Otra", email: "otra@example.com" });
    });

    it("nombre en blanco y correo vacío no llaman a la API y enfocan el primero", async () => {
        const { http, ui } = setup();
        ui.type("name", "   ");
        ui.type("email", "");
        await ui.submit();
        http.expectNone(URL);
        expect(ui.errorsFor("name")).toEqual(["Escribe tu nombre."]);
        expect(ui.errorsFor("email")).toEqual(["Escribe tu correo electrónico."]);
        expect(document.activeElement).toBe(ui.inputs().name);
    });

    it("200: actualiza el usuario, avisa «Perfil actualizado.» y queda sin cambios pendientes", async () => {
        const { auth, fixture, http, toasts, ui } = setup();
        ui.type("name", "Ana María");
        await ui.submit();
        http.expectOne(URL).flush({ ...USER, name: "Ana María" });
        await settle(fixture);
        expect(auth.updateUser).toHaveBeenCalledExactlyOnceWith({ ...USER, name: "Ana María" });
        expect(toasts.toasts().map((t) => [t.variant, t.message])).toEqual([["success", "Perfil actualizado."]]);
        expect(ui.inputs().name.value).toBe("Ana María");
        expect(ui.button().getAttribute("aria-disabled")).toBe("true");
        expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        http.expectNone("/api/v1/auth/me");
    });

    it("400 con detalles: dos mensajes por campo traducidos y foco al primero", async () => {
        const { fixture, http, ui } = setup();
        ui.type("name", "x");
        ui.type("email", "nope");
        await ui.submit();
        fail(http, 400, "invalid_request", [
            { field: "name", message: "Required." },
            { field: "name", message: "Must be at most 100 characters." },
            { field: "email", message: "Must be a valid email address." },
            { field: "email", message: "Must be at most 254 characters." },
        ]);
        await settle(fixture);
        expect(ui.errorsFor("name")).toEqual(["Escribe tu nombre.", "El nombre admite hasta 100 caracteres."]);
        expect(ui.errorsFor("email")).toEqual([
            "Escribe un correo electrónico válido.",
            "El correo admite hasta 254 caracteres.",
        ]);
        expect(ui.alerts()).toHaveLength(0);
        expect(document.activeElement).toBe(ui.inputs().name);
    });

    it("409: «Ya existe una cuenta con este correo.» bajo el correo y lo escrito se conserva", async () => {
        const { fixture, http, ui } = setup();
        ui.type("email", "dup@example.com");
        await ui.submit();
        fail(http, 409, "conflict");
        await settle(fixture);
        expect(ui.errorsFor("email")).toEqual(["Ya existe una cuenta con este correo."]);
        expect(ui.inputs().email.value).toBe("dup@example.com");
        expect(ui.alerts()).toHaveLength(0);
    });

    it.each([
        [400, "invalid_request", "Revisa los datos e inténtalo de nuevo."],
        [500, "internal_server_error", "Algo salió mal de nuestro lado. Inténtalo más tarde."],
        [403, "forbidden", "No tienes permiso para hacer esto."],
    ])(
        "%i sin campos: zx-alert de error con el mensaje de la API y el texto conservado",
        async (status, code, text) => {
            const { fixture, http, ui } = setup();
            ui.type("name", "Otra");
            await ui.submit();
            fail(http, status, code);
            await settle(fixture);
            const alert = ui.alerts()[0];
            expect(alert.getAttribute("role")).toBe("alert");
            expect(alert.textContent).toContain(text);
            expect(ui.inputs().name.value).toBe("Otra");
        },
    );

    it("sin red: zx-alert con el mensaje de red", async () => {
        const { fixture, http, ui } = setup();
        ui.type("name", "Otra");
        await ui.submit();
        http.expectOne(URL).error(new ProgressEvent("error"));
        await settle(fixture);
        expect(ui.alerts()[0]?.textContent).toContain("No hay conexión con el servidor. Revisa tu red.");
    });

    it("mientras guarda el botón muestra «Guardando…» y un segundo envío no repite la petición", async () => {
        const { fixture, http, ui } = setup();
        ui.type("name", "Otra");
        await ui.submit();
        expect(ui.button().textContent).toContain("Guardando…");
        expect(ui.button().getAttribute("aria-busy")).toBe("true");
        ui.button().click();
        await ui.submit();
        const req = http.expectOne(URL);
        req.flush({ ...USER, name: "Otra" });
        await settle(fixture);
        http.expectNone(URL);
    });
});
