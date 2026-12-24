import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { queryButton, queryInput, spacedText } from "@app/testing/dom";
import { RecoverFormComponent } from "./recover-form.component";

const URL = "/api/v1/auth/password-recovery";

function setup(initialEmail = "") {
    TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(RecoverFormComponent);
    fixture.componentRef.setInput("initialEmail", initialEmail);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
        for (let i = 0; i < 14; i++) {
            await Promise.resolve();
            fixture.detectChanges();
        }
    };
    return {
        fixture,
        el,
        settle,
        http: TestBed.inject(HttpTestingController),
        text: () => spacedText(el),
        email: () => queryInput(el, "input[type=email]"),
        button: () => queryButton(el, "button[type=submit]"),
        type: (value: string) => {
            const input = queryInput(el, "input[type=email]");
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        submit: async () => {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle();
        },
        reply: async (status: number, details: { field: string; message: string }[] = []) => {
            const request = TestBed.inject(HttpTestingController).expectOne(URL);
            if (status === 202) {
                request.flush(null, { status, statusText: "Accepted" });
            } else {
                request.flush(
                    {
                        error: {
                            code: status === 429 ? "too_many_requests" : "invalid_request",
                            message: "x",
                            details,
                        },
                    },
                    { status, statusText: "err", headers: { "Retry-After": "75" } },
                );
            }
            await settle();
        },
    };
}

describe("RecoverFormComponent", () => {
    beforeEach(() => {
        sessionStorage.clear();
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    });
    afterEach(() => {
        vi.useRealTimers();
        document.body.replaceChildren();
    });

    it("conserva el correo ya escrito y con 202 responde lo mismo exista o no, bloqueando 60 s", async () => {
        const { email, submit, reply, text, button, settle, http } = setup("nadie@example.com");
        expect(email().value).toBe("nadie@example.com");
        expect(button().textContent.trim()).toBe("Enviar enlace");
        await submit();
        await reply(202);
        expect(text()).toContain(
            "Si hay una cuenta con ese correo, te enviamos un enlace. Vale 30 minutos; revisa también el spam. " +
                "Si llega ahí, márcalo como deseado.",
        );
        expect(text()).toContain("Podrás reenviar en 01:00");
        expect(button().textContent.trim()).toBe("Reenviar correo");
        expect(button().getAttribute("aria-disabled")).toBe("true");
        await submit();
        http.expectNone(URL);
        vi.advanceTimersByTime(60_000);
        await settle();
        expect(button().hasAttribute("aria-disabled")).toBe(false);
    });

    it("corregir el correo tras enviarlo no obliga a esperar", async () => {
        const { submit, reply, type, button, text } = setup("a@example.com");
        await submit();
        await reply(202);
        type("b@example.com");
        expect(button().textContent.trim()).toBe("Enviar enlace");
        expect(button().hasAttribute("aria-disabled")).toBe(false);
        expect(text()).not.toContain("Si hay una cuenta");
    });

    it("con 429 bloquea con la cuenta atrás y con 400 marca el campo", async () => {
        const first = setup("a@example.com");
        await first.submit();
        await first.reply(400, [{ field: "email", message: "Must be a valid email address." }]);
        expect(first.text()).toContain("Escribe un correo electrónico válido.");
        expect(first.email().getAttribute("aria-invalid")).toBe("true");
        first.type("c@example.com");
        await first.submit();
        await first.reply(429);
        expect(first.text()).toContain("Ya pediste varios correos. Vuelve a intentarlo en 01:15");
        expect(first.button().getAttribute("aria-disabled")).toBe("true");
    });

    it("sin correo no llama y «Volver a iniciar sesión» devuelve lo escrito", async () => {
        const { submit, http, text, type, el, fixture } = setup();
        await submit();
        http.expectNone(URL);
        expect(text()).toContain("Escribe tu correo electrónico.");
        const back = vi.fn();
        fixture.componentInstance.back.subscribe(back);
        type("z@example.com");
        [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Volver a iniciar sesión"))?.click();
        expect(back).toHaveBeenCalledWith("z@example.com");
    });
});
