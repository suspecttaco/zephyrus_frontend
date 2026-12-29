import { DIALOG_DATA } from "@angular/cdk/dialog";
import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { convertToParamMap, Router } from "@angular/router";
import { APP_VERSION } from "@app/core/app-version";
import { fakeAuth, httpProviders, problem, settle, USER } from "@app/shared/account/account-testing";
import { ModalSession, ToastService } from "@app/shared";
import { query, queryButton, spacedText } from "@app/testing/dom";
import { FeedbackDialogComponent } from "./feedback-dialog.component";
import routes from "./feedback-modal.routes";

const URL = "/api/v1/comentarios";
const NOTICE =
    "Lo leerá quien administra Zaldeo con tu nombre y correo. Junto a tu mensaje se envían la pantalla en la que estás, la versión de la app, tu navegador y el tamaño de la ventana. No incluyas contraseñas ni datos bancarios.";

function setup(url = "/cuentas/abc?vista=ciclo(modal:comentario)") {
    const requestClose = vi.fn(() => Promise.resolve());
    const complete = vi.fn(() => Promise.resolve());
    const session = new ModalSession(convertToParamMap({}), "lg", "t-id", "d-id", { requestClose, complete });
    TestBed.configureTestingModule({
        providers: [
            ...httpProviders(fakeAuth({ ...USER, role: "READER" })),
            { provide: Router, useValue: { url } },
            { provide: DIALOG_DATA, useValue: { session } },
        ],
    });
    const fixture = TestBed.createComponent(FeedbackDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    const textarea = () => query(el, "textarea") as HTMLTextAreaElement;
    const write = (value: string) => {
        textarea().value = value;
        textarea().dispatchEvent(new Event("input"));
        fixture.detectChanges();
    };
    const submit = async () => {
        el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(fixture);
    };
    const button = () => queryButton(el, "[data-testid=submit]");
    const fail = async (
        status: number,
        code: string,
        details: { field: string; message: string }[] = [],
        headers: Record<string, string> = {},
    ) => {
        const { body, init } = problem(status, code, details, headers);
        http.expectOne(URL).flush(body, init);
        await settle(fixture);
    };
    const radio = (name: string) =>
        [...el.querySelectorAll<HTMLButtonElement>("[role=radio]")].find((item) => item.textContent.trim() === name);
    const toasts = () =>
        TestBed.inject(ToastService)
            .toasts()
            .map((toast) => toast.message);
    return {
        fixture,
        el,
        http,
        requestClose,
        complete,
        textarea,
        write,
        submit,
        button,
        fail,
        radio,
        toasts,
        text: () => spacedText(el),
    };
}

afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
});

describe("FeedbackDialogComponent: formulario (R3, R4)", () => {
    it("tiene tipo (Problema por defecto), texto con contador y maxlength, botones y la nota visible", () => {
        const env = setup();
        expect(query(env.el, "h2").textContent.trim()).toBe("Enviar comentario");
        const radios = [...env.el.querySelectorAll("[role=radio]")];
        expect(radios.map((radio) => radio.textContent.trim())).toEqual(["Problema", "Idea", "Otro"]);
        expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
        expect(query(env.el, "[role=radiogroup]").getAttribute("aria-label")).toBe("Tipo");
        expect(env.textarea().labels[0].textContent).toBe("Tu comentario");
        expect(env.textarea().getAttribute("placeholder")).toBe("¿Qué pasó o qué te gustaría?");
        expect(env.textarea().getAttribute("maxlength")).toBe("2000");
        expect(env.textarea().rows).toBe(6);
        expect(env.text()).toContain("0 / 2000");
        env.write("Hola mundo");
        expect(env.text()).toContain("10 / 2000");
        const notice = query(env.el, "[data-testid=feedback-notice]");
        expect(notice.textContent.trim()).toBe(NOTICE);
        expect(notice.closest("details")).toBeNull();
        expect(env.text()).not.toMatch(/responder|respuesta/i);
        expect(env.button().textContent.trim()).toBe("Enviar");
        expect(env.text()).toContain("Cancelar");
    });
});

describe("FeedbackDialogComponent: validación (R5)", () => {
    it.each([
        ["", "Escribe tu comentario."],
        ["corto", "Escribe al menos 10 caracteres."],
        ["a".repeat(2001), "Usa como máximo 2000 caracteres."],
        ["con campana \u0007 dentro", "Quita los caracteres que no se pueden imprimir."],
    ])("con %j no envía y muestra «%s» bajo el campo", async (value, message) => {
        const env = setup();
        env.write(value);
        await env.submit();
        env.http.expectNone(URL);
        expect(env.textarea().getAttribute("aria-invalid")).toBe("true");
        expect(query(env.el, "zx-textarea-field ul").textContent).toContain(message);
    });
});

describe("FeedbackDialogComponent: envío (R6-R10)", () => {
    it("manda solo los campos del contrato, con la pantalla de fondo, la versión y la ventana al abrir", async () => {
        const width = window.innerWidth;
        const height = window.innerHeight;
        const env = setup();
        Object.defineProperty(window, "innerHeight", { value: 300, configurable: true });
        env.radio("Idea")?.click();
        env.write("  Primera línea\nsegunda línea  ");
        await env.submit();
        const request = env.http.expectOne(URL);
        expect(request.request.method).toBe("POST");
        expect(request.request.body).toEqual({
            type: "IDEA",
            message: "Primera línea\nsegunda línea",
            page: "/cuentas/abc",
            appVersion: APP_VERSION,
            screenWidth: width,
            screenHeight: height,
        });
        Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
    });

    it("omite page cuando la ruta no cumple el formato", async () => {
        const env = setup("/café(modal:comentario)");
        env.write("Un comentario válido");
        await env.submit();
        expect(env.http.expectOne(URL).request.body).not.toHaveProperty("page");
    });

    it("mientras envía dice «Enviando…» y no admite otro envío; con 201 cierra y avisa", async () => {
        const env = setup();
        env.write("Un comentario válido");
        await env.submit();
        expect(env.button().textContent).toContain("Enviando…");
        await env.submit();
        const requests = env.http.match(URL);
        expect(requests).toHaveLength(1);
        requests[0].flush({ id: "1", type: "BUG", status: "NEW", createdAt: "2026-12-28T00:00:00Z" });
        await settle(env.fixture);
        expect(env.complete).toHaveBeenCalledTimes(1);
        expect(env.toasts()).toEqual(["Comentario enviado. Gracias."]);
        expect(env.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    });

    it("si el formulario ya se descartó, avisa del envío sin volver a navegar", async () => {
        const env = setup();
        env.write("Un comentario válido");
        await env.submit();
        const request = env.http.expectOne(URL);
        env.fixture.destroy();
        request.flush({ id: "1", type: "BUG", status: "NEW", createdAt: "2026-12-28T00:00:00Z" });
        for (let i = 0; i < 10; i++) {
            await Promise.resolve();
        }
        expect(env.complete).not.toHaveBeenCalled();
    });
});

describe("FeedbackDialogComponent: fallos (R11, R12)", () => {
    async function sent() {
        const env = setup();
        env.radio("Otro")?.click();
        env.write("Un comentario válido");
        await env.submit();
        return env;
    }
    const kept = (env: Awaited<ReturnType<typeof sent>>) => {
        expect(env.textarea().value).toBe("Un comentario válido");
        expect(env.radio("Otro")?.getAttribute("aria-checked")).toBe("true");
        expect(env.complete).not.toHaveBeenCalled();
    };

    it("429 con menos de una hora: cuenta atrás mm:ss, «Enviar» bloqueado y al terminar se puede enviar", async () => {
        vi.useFakeTimers();
        const env = await sent();
        await env.fail(429, "too_many_requests", [], { "Retry-After": "75" });
        expect(env.text()).toContain("Llegaste al límite de envíos. Tu texto se conserva; podrás enviarlo en 01:15 .");
        expect(env.button().getAttribute("aria-disabled")).toBe("true");
        await env.submit();
        env.http.expectNone(URL);
        kept(env);
        vi.advanceTimersByTime(75_000);
        await settle(env.fixture);
        expect(env.button().getAttribute("aria-disabled")).toBeNull();
        expect(env.el.querySelector("[data-testid=retry-clock]")).toBeNull();
        await env.submit();
        expect(env.http.match(URL)).toHaveLength(1);
    });

    it.each([
        ["3600", "1 h"],
        ["7260", "3 h"],
    ])("429 con %s s: horas redondeadas hacia arriba (%s)", async (seconds, label) => {
        const env = await sent();
        await env.fail(429, "too_many_requests", [], { "Retry-After": seconds });
        expect(query(env.el, "[data-testid=retry-clock]").textContent.trim()).toBe(label);
    });

    it("429 sin cabecera espera 60 s", async () => {
        const env = await sent();
        await env.fail(429, "too_many_requests");
        expect(query(env.el, "[data-testid=retry-clock]").textContent.trim()).toBe("01:00");
        kept(env);
    });

    it("400 de «message» se muestra bajo el campo, sin alerta", async () => {
        const env = await sent();
        await env.fail(400, "invalid_request", [{ field: "message", message: "Must be at least 10 characters." }]);
        expect(query(env.el, "zx-textarea-field ul").textContent).toContain("10");
        expect(env.el.querySelector("zx-alert")).toBeNull();
        kept(env);
    });

    it.each([
        [400, "invalid_request", "Revisa los datos e inténtalo de nuevo."],
        [401, "unauthorized", "Tu sesión no es válida o expiró."],
        [413, "payload_too_large", "La información enviada es demasiado grande."],
    ])("%s sin campo muestra una alerta y conserva lo escrito", async (status, code, message) => {
        const env = await sent();
        await env.fail(status, code, status === 400 ? [{ field: "page", message: "Invalid format." }] : []);
        expect(query(env.el, "zx-alert").textContent).toContain(message);
        kept(env);
    });

    it.each([0, 500, 503])("con %s advierte que no se sabe si llegó y no reintenta sola", async (status) => {
        const env = await sent();
        const request = env.http.expectOne(URL);
        if (status === 0) {
            request.error(new ProgressEvent("error"));
        } else {
            request.flush("", { status, statusText: "e" });
        }
        await settle(env.fixture);
        expect(env.text()).toContain(
            "No sabemos si tu comentario llegó. Tu texto se conserva; si lo envías otra vez puede quedar repetido.",
        );
        env.http.expectNone(URL);
        kept(env);
    });
});

describe("descarte y ruta (R2, R13)", () => {
    it("hay cambios solo cuando hay texto escrito, y «Cancelar» pide el cierre", () => {
        const env = setup();
        expect(env.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        env.radio("Idea")?.click();
        expect(env.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        env.write("a");
        expect(env.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
        [...env.el.querySelectorAll("button")].find((item) => item.textContent.trim() === "Cancelar")?.click();
        expect(env.requestClose).toHaveBeenCalledTimes(1);
    });

    it("el modal es «lg», confirma el descarte con sus textos y no exige permiso de escritura", () => {
        const [route] = routes;
        expect(route.canActivate).toBeUndefined();
        expect(route.canDeactivate).toHaveLength(1);
        expect(route.data?.["modal"]).toMatchObject({
            size: "lg",
            discard: {
                discardTitle: "¿Descartar el comentario?",
                discardMessage: "Lo que escribiste no se ha enviado.",
                discardConfirm: "Descartar",
                discardCancel: "Seguir escribiendo",
            },
        });
    });
});

describe("FeedbackDialogComponent: cupo (F66)", () => {
    it("no se confunde con el límite de envíos ni bloquea", async () => {
        const env = setup();
        env.write("Algo falló");
        await env.submit();
        await env.fail(429, "write_quota_exceeded", [], { "Retry-After": "90" });
        expect(env.text()).toContain("Vuelve a intentarlo en 01:30.");
        expect(env.el.querySelector("[data-testid=retry-clock]")).toBeNull();
        expect(env.button().getAttribute("aria-disabled")).toBeNull();
        expect(env.textarea().value).toBe("Algo falló");
    });
});
