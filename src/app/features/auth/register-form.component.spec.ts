import { Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { Router } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { RegisterFormComponent } from "./register-form.component";
import { queryInput, queryButton } from "@app/testing/dom";
import { fakeGoogle } from "@app/testing/google";

@Component({
    imports: [RegisterFormComponent],
    template: `<zx-register-form [returnTo]="returnTo()" />`,
})
class HostComponent {
    readonly returnTo = signal<string | null>(null);
}

function apiError(
    status: number,
    code: ConstructorParameters<typeof ApiError>[1],
    details: { field: string; message: string }[] = [],
) {
    return new ApiError(status, code, "x", details);
}

async function settle(fixture: ComponentFixture<HostComponent>) {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

type Field = "name" | "email" | "password";

function setup(google = fakeGoogle()) {
    const register = vi
        .fn<(input: { name: string; email: string; password: string; remember?: boolean }) => Promise<void>>()
        .mockResolvedValue(undefined);
    const navigateByUrl = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            { provide: AuthService, useValue: { register } },
            { provide: Router, useValue: { navigateByUrl } },
            ...google.providers,
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const inputs = () => ({
        name: queryInput(el, 'input[autocomplete="name"]'),
        email: queryInput(el, 'input[type="email"]'),
        password: queryInput(el, "input[autocomplete=new-password]"),
    });
    return {
        fixture,
        host: fixture.componentInstance,
        register,
        navigateByUrl,
        el,
        inputs,
        button: () => queryButton(el, 'button[type="submit"]'),
        alerts: () => [...el.querySelectorAll("zx-alert")],
        type(field: Field, value: string) {
            const input = inputs()[field];
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        async submit() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
        errorsFor(field: Field) {
            const ids = (inputs()[field].getAttribute("aria-describedby") ?? "").split(" ");
            const list = ids.map((id) => el.querySelector<HTMLElement>(`ul[id="${id}"]`)).find((node) => node);
            return list ? [...list.querySelectorAll("li")].map((li) => li.textContent.replace("error", "").trim()) : [];
        },
    };
}

function fill(ctx: ReturnType<typeof setup>) {
    ctx.type("name", "Ana");
    ctx.type("email", "ana@example.com");
    ctx.type("password", "  clave123  ");
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("RegisterFormComponent", () => {
    it("muestra la ayuda de contraseña, el aviso de rol Miembro y los autocompletados", () => {
        const ctx = setup();
        expect(ctx.el.textContent).toContain("Mínimo 8 caracteres, con al menos una letra y un número.");
        expect(ctx.el.textContent).toContain("Toda cuenta nueva inicia con rol global de Miembro.");
        expect(ctx.inputs().name.getAttribute("autocomplete")).toBe("name");
        expect(ctx.inputs().email.getAttribute("autocomplete")).toBe("username");
        expect(ctx.inputs().password.getAttribute("autocomplete")).toBe("new-password");
        expect(ctx.inputs().password.getAttribute("aria-describedby")).toBeTruthy();
        expect(ctx.el.querySelector("form")?.hasAttribute("novalidate")).toBe(true);
        expect(ctx.button().textContent.trim()).toBe("Crear cuenta en Zaldeo");
        expect(ctx.el.querySelector<HTMLInputElement>("input[autocomplete=name]")?.placeholder).toBe("Ej. Ana Gómez");
        expect(ctx.inputs().password.placeholder).toBe("••••••••");
    });

    it("envía { name, email, password, remember: false } con la contraseña sin recortar y navega", async () => {
        const ctx = setup();
        fill(ctx);
        await ctx.submit();
        expect(ctx.register).toHaveBeenCalledExactlyOnceWith({
            name: "Ana",
            email: "ana@example.com",
            password: "  clave123  ",
            remember: false,
        });
        expect(ctx.navigateByUrl).toHaveBeenCalledExactlyOnceWith("/", { replaceUrl: true });
    });

    it("ofrece la casilla «Mantener sesión» desmarcada tras el aviso de rol y la envía como remember", async () => {
        const ctx = setup();
        const checkbox = ctx.el.querySelector<HTMLInputElement>('zx-checkbox input[type="checkbox"]');
        expect(checkbox?.checked).toBe(false);
        expect(ctx.el.querySelector("zx-checkbox")?.textContent).toContain("Mantener sesión iniciada en este equipo");
        fill(ctx);
        checkbox?.click();
        ctx.fixture.detectChanges();
        await ctx.submit();
        expect(ctx.register).toHaveBeenCalledExactlyOnceWith({
            name: "Ana",
            email: "ana@example.com",
            password: "  clave123  ",
            remember: true,
        });
    });

    it("navega a un retorno interno seguro e ignora uno externo", async () => {
        const ctx = setup();
        ctx.host.returnTo.set("/cuentas");
        ctx.fixture.detectChanges();
        fill(ctx);
        await ctx.submit();
        expect(ctx.navigateByUrl).toHaveBeenLastCalledWith("/cuentas", { replaceUrl: true });
        ctx.host.returnTo.set("//evil.com");
        ctx.fixture.detectChanges();
        await ctx.submit();
        expect(ctx.navigateByUrl).toHaveBeenLastCalledWith("/", { replaceUrl: true });
    });

    it("un nombre en blanco no llama a la API y enfoca el nombre", async () => {
        const ctx = setup();
        ctx.type("name", "   ");
        ctx.type("email", "ana@example.com");
        ctx.type("password", "clave123");
        await ctx.submit();
        expect(ctx.register).not.toHaveBeenCalled();
        expect(ctx.errorsFor("name")).toEqual(["Escribe tu nombre."]);
        expect(document.activeElement).toBe(ctx.inputs().name);
    });

    it("campos vacíos muestran los textos de required y no llaman a la API", async () => {
        const ctx = setup();
        await ctx.submit();
        expect(ctx.register).not.toHaveBeenCalled();
        expect(ctx.errorsFor("name")).toEqual(["Escribe tu nombre."]);
        expect(ctx.errorsFor("email")).toEqual(["Escribe tu correo electrónico."]);
        expect(ctx.errorsFor("password")).toEqual(["Escribe una contraseña."]);
    });

    it("409: error bajo el correo y foco en el correo", async () => {
        const ctx = setup();
        ctx.register.mockRejectedValue(apiError(409, "conflict"));
        fill(ctx);
        await ctx.submit();
        expect(ctx.errorsFor("email")).toEqual(["Ya existe una cuenta con este correo. Inicia sesión o usa otro."]);
        expect(ctx.inputs().email.getAttribute("aria-invalid")).toBe("true");
        expect(document.activeElement).toBe(ctx.inputs().email);
        expect(ctx.alerts()).toHaveLength(0);
        expect(ctx.navigateByUrl).not.toHaveBeenCalled();
    });

    it("400 con dos mensajes de contraseña los muestra ambos y conserva lo escrito", async () => {
        const ctx = setup();
        ctx.register.mockRejectedValue(
            apiError(400, "invalid_request", [
                { field: "password", message: "Must be at least 8 bytes long." },
                { field: "password", message: "Must contain at least one digit." },
                { field: "email", message: "Must be a valid email address." },
                { field: "name", message: "Must be at most 100 characters." },
            ]),
        );
        fill(ctx);
        await ctx.submit();
        expect(ctx.errorsFor("password")).toEqual([
            "La contraseña debe tener al menos 8 caracteres.",
            "La contraseña debe incluir al menos un número.",
        ]);
        expect(ctx.errorsFor("email")).toEqual(["Escribe un correo electrónico válido."]);
        expect(ctx.errorsFor("name")).toEqual(["El nombre admite hasta 100 caracteres."]);
        expect(document.activeElement).toBe(ctx.inputs().name);
        expect(ctx.inputs().name.value).toBe("Ana");
        expect(ctx.inputs().password.value).toBe("  clave123  ");
    });

    it("un campo ajeno en details cae en el aviso del formulario sin eco", async () => {
        const ctx = setup();
        ctx.register.mockRejectedValue(
            apiError(400, "invalid_request", [{ field: "role", message: "Unknown field." }]),
        );
        fill(ctx);
        await ctx.submit();
        expect(ctx.alerts()[0]?.textContent).toContain("Revisa los datos e inténtalo de nuevo.");
        expect(ctx.alerts()[0]?.textContent).not.toContain("role");
    });

    it("el 429 no existe aquí: un 5xx usa describeApiError y no bloquea el botón", async () => {
        const ctx = setup();
        ctx.register.mockRejectedValue(apiError(500, "internal_server_error"));
        fill(ctx);
        await ctx.submit();
        expect(ctx.alerts()[0]?.textContent).toContain("Algo salió mal de nuestro lado. Inténtalo más tarde.");
        expect(ctx.button().hasAttribute("aria-disabled")).toBe(false);
    });

    it("botón cargando con «Creando cuenta…» y sin reenvíos", async () => {
        const ctx = setup();
        let finish: () => void = () => undefined;
        ctx.register.mockImplementation(
            () =>
                new Promise<void>((resolve) => {
                    finish = resolve;
                }),
        );
        fill(ctx);
        void ctx.submit();
        await settle(ctx.fixture);
        expect(ctx.button().getAttribute("aria-busy")).toBe("true");
        expect(ctx.button().textContent).toContain("Creando cuenta…");
        await ctx.submit();
        expect(ctx.register).toHaveBeenCalledTimes(1);
        finish();
        await settle(ctx.fixture);
    });
});

describe("RegisterFormComponent: Google", () => {
    it("ofrece «Registrarse con Google» sobre el formulario y sale como registro", async () => {
        const google = fakeGoogle(true);
        const { el, fixture, register, button } = setup(google);
        const texts = [...el.querySelectorAll("button")].map((node) => node.textContent.trim());
        expect(texts[0]).toBe("Registrarse con Google");
        expect(el.querySelector("zx-google-access")?.nextElementSibling?.tagName).toBe("FORM");
        el.querySelector<HTMLButtonElement>("zx-google-button button")?.click();
        await settle(fixture);
        expect(google.start).toHaveBeenCalledWith(
            { remember: false, retorno: null, modo: "register" },
            expect.any(Function),
        );
        expect(button().getAttribute("aria-disabled")).toBe("true");
        expect(register).not.toHaveBeenCalled();
    });
});

describe("RegisterFormComponent: freno de altas (F66)", () => {
    it.each([
        [5400, "Podrás registrarte en 2 h."],
        [null, "Vuelve a intentarlo más tarde."],
    ])("con espera %s conserva lo escrito, sin hablar de inicios de sesión ni bloquear", async (retry, tail) => {
        const ctx = setup();
        ctx.register.mockRejectedValue(new ApiError(429, "too_many_requests", "x", [], null, retry));
        fill(ctx);
        await ctx.submit();
        const message = ctx.alerts()[0]?.textContent ?? "";
        expect(message).toContain(`Se crearon demasiadas cuentas desde tu conexión. ${tail}`);
        expect(message).not.toContain("intentos");
        expect(ctx.inputs().email.value).toBe("ana@example.com");
        expect(ctx.button().getAttribute("aria-disabled")).toBeNull();
    });
});
