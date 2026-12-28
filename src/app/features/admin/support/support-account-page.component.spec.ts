import { Dialog } from "@angular/cdk/dialog";
import { TestBed } from "@angular/core/testing";
import type { SupportAccount } from "@app/core/account-support/support-model";
import { AuthMethodsStore } from "@app/core/auth/auth-methods";
import { spacedText } from "@app/testing/dom";
import {
    byTestId,
    failure,
    ME_URL,
    must,
    press,
    resetBody,
    sessionAdmin,
    settle,
    setup,
    sleep,
    toastMessages,
    type Env,
} from "../admin-testing";
import { MEMBER_ID } from "../users/users-fixtures";
import { supportAccount, supportPage, supportRequest } from "./support-fixtures";

const ACCOUNT = `/api/v1/soporte/usuarios/${MEMBER_ID}`;
const LINK = `${ACCOUNT}/enlace-contrasena`;
const CHANGE = `${ACCOUNT}/cambio-correo`;
const LIST = "/api/v1/soporte/solicitudes";
const METHODS = "/api/v1/auth/methods";
const REASON = "Perdió el acceso a su buzón";

afterEach(() => {
    resetBody();
});

const pending = (env: Env, url: string) => env.http.match((request) => request.url === url);

async function reply(env: Env, url: string, body: object | null, status = 200, headers: Record<string, string> = {}) {
    TestBed.tick();
    const [request] = pending(env, url);
    if (status < 300) {
        request.flush(body, { status, statusText: "ok" });
    } else {
        const { init } = failure(status);
        request.flush(body ?? failure(status).body, { ...init, headers });
    }
    await settle(env.fixture);
    await sleep(0);
    await settle(env.fixture);
    return request;
}

const rejection = (field: string, reason: string) => ({
    error: { code: "unprocessable_entity", message: "x", details: [{ field, reason, message: "x" }] },
});

async function loaded(account: SupportAccount = supportAccount()) {
    const env = await setup({ url: `/administracion/soporte/${MEMBER_ID}` });
    await reply(env, ACCOUNT, account);
    const [list] = pending(env, LIST);
    expect(list.request.params.toString()).toBe(`usuarioId=${MEMBER_ID}&page=1&limit=20`);
    list.flush(supportPage(account.openRequest ? [account.openRequest] : []));
    await settle(env.fixture);
    return env;
}

const button = (env: Env, id: string) => must(byTestId(env.root, id)) as HTMLButtonElement;
const dialog = () => must(document.querySelector<HTMLElement>("[role=dialog]"));
const submitButton = () => must(dialog().querySelector<HTMLButtonElement>("[data-testid=support-submit]"));
const blocked = (element: Element) => element.getAttribute("aria-disabled") === "true";

async function type(env: Env, selector: string, value: string) {
    const field = must(dialog().querySelector<HTMLInputElement>(selector));
    field.value = value;
    field.dispatchEvent(new Event("input"));
    await settle(env.fixture);
}

async function check(env: Env) {
    must(dialog().querySelector<HTMLInputElement>("input[type=checkbox]")).click();
    await settle(env.fixture);
}

async function send(env: Env) {
    submitButton().click();
    await settle(env.fixture);
}

async function openLink(account?: SupportAccount) {
    const env = await loaded(account);
    button(env, "send-link").click();
    await settle(env.fixture);
    return env;
}

async function openEmail(hasPassword = true) {
    const env = await loaded();
    button(env, "change-email").click();
    await settle(env.fixture);
    for (const request of pending(env, METHODS)) {
        request.flush({ hasPassword, google: null });
    }
    await TestBed.inject(AuthMethodsStore).load();
    await settle(env.fixture);
    return env;
}

async function fillEmail(env: Env, password: string | null = "clave-admin-1") {
    await type(env, "input[type=email]", "nuevo@example.com");
    await type(env, "textarea", `  ${REASON}  `);
    await check(env);
    if (password !== null) {
        await type(env, "input[autocomplete=current-password]", password);
    }
}

const closed = (env: Env) =>
    vi.waitFor(async () => {
        await settle(env.fixture);
        expect(TestBed.inject(Dialog).openDialogs).toHaveLength(0);
    });

describe("Soporte: ficha (R3, R4)", () => {
    it("muestra nombre, correo confirmado, contraseña, Google y las dos acciones", async () => {
        const env = await loaded(supportAccount({ emailVerified: false, hasPassword: false, googleLinked: true }));
        const card = spacedText(must(byTestId(env.root, "support-account")));
        for (const part of ["Luis Prueba", "luis@example.com", "Correo sin confirmar", "Sin contraseña", "Vinculado"]) {
            expect(card).toContain(part);
        }
        expect(blocked(button(env, "send-link"))).toBe(false);
        expect(blocked(button(env, "change-email"))).toBe(false);
        expect(env.root.textContent).toContain("Todavía no hay solicitudes");
        expect(byTestId(env.root, "section-tab-soporte")?.getAttribute("aria-selected")).toBe("true");
    });

    it.each([
        [supportAccount({ blockedReason: "self" }), "No puedes dar soporte a tu propia cuenta"],
        [supportAccount({ blockedReason: "system_admin" }), "No se puede dar soporte a otro administrador"],
        [supportAccount({ mailEnabled: false }), "El envío de correo está desactivado"],
    ])("%#: las dos acciones quedan deshabilitadas con su motivo", async (account, reason) => {
        const env = await loaded(account);
        for (const id of ["send-link", "change-email"]) {
            expect(blocked(button(env, id))).toBe(true);
            expect(button(env, id).getAttribute("aria-describedby")).toBe("support-blocked");
            button(env, id).click();
        }
        await settle(env.fixture);
        expect(spacedText(must(byTestId(env.root, "blocked-reason")))).toBe(reason);
        expect(document.querySelector("[role=dialog]")).toBeNull();
    });

    it("con un cambio abierto solo se deshabilita «Cambiar correo» y se ofrece cancelarlo una vez", async () => {
        const env = await loaded(supportAccount({ openRequest: supportRequest() }));
        expect(blocked(button(env, "send-link"))).toBe(false);
        expect(blocked(button(env, "change-email"))).toBe(true);
        expect(spacedText(must(byTestId(env.root, "email-blocked-reason")))).toBe("Ya hay un cambio en curso");
        expect(env.root.querySelectorAll("[data-testid=cancel-request]")).toHaveLength(1);
        expect(spacedText(must(byTestId(env.root, "open-request")))).toContain("nuevo@example.com");
    });

    it("un 404 dice que la cuenta no existe y enlaza a Usuarios", async () => {
        const env = await setup({ url: `/administracion/soporte/${MEMBER_ID}` });
        expect(env.root.querySelector("zx-skeleton")).not.toBeNull();
        await reply(env, ACCOUNT, null, 404);
        expect(env.root.textContent).toContain("Esa cuenta no existe");
        expect(env.root.querySelector("zx-empty-state a")?.getAttribute("href")).toBe("/administracion/usuarios");
    });

    it("otro error ofrece reintentar", async () => {
        const env = await setup({ url: `/administracion/soporte/${MEMBER_ID}` });
        await reply(env, ACCOUNT, null, 500);
        press(must(env.root.querySelector("zx-error-state")), "Reintentar");
        await settle(env.fixture);
        await reply(env, ACCOUNT, supportAccount());
        expect(byTestId(env.root, "support-account")).not.toBeNull();
    });
});

describe("Soporte: enlace de contraseña (R5, R7, R8, R21)", () => {
    it("exige motivo válido y casilla, no tiene campo de contraseña y envía el cuerpo exacto", async () => {
        const env = await openLink();
        expect(dialog().textContent).toContain("luis@example.com");
        expect(dialog().querySelector("input[type=password]")).toBeNull();
        expect(must(dialog().querySelector<HTMLInputElement>("input[type=checkbox]")).checked).toBe(false);
        expect(blocked(submitButton())).toBe(true);
        await type(env, "textarea", "corto");
        await check(env);
        await send(env);
        env.http.expectNone(LINK);
        await type(env, "textarea", `  ${REASON}  `);
        expect(blocked(submitButton())).toBe(false);
        await send(env);
        expect(submitButton().textContent).toContain("Procesando…");
        submitButton().click();
        const requests = pending(env, LINK);
        expect(requests).toHaveLength(1);
        expect(requests[0].request.body).toEqual({ reason: REASON, identityVerified: true });
        requests[0].flush(supportRequest({ kind: "password_link" }), { status: 202, statusText: "Accepted" });
        await closed(env);
        expect(toastMessages(env)).toContain("Enlace en camino a luis@example.com");
        expect(pending(env, ACCOUNT)).toHaveLength(1);
        expect(pending(env, LIST)).toHaveLength(1);
        expect(JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)])).not.toContain(REASON);
    });

    async function ready() {
        const env = await openLink();
        await type(env, "textarea", REASON);
        await check(env);
        await send(env);
        return env;
    }

    it.each([
        ["600", "Llegaste al límite. Podrás intentarlo en 10:00."],
        ["7200", "Llegaste al límite. Podrás intentarlo en 2 h."],
        ["2592000", "Llegaste al límite. Podrás intentarlo en 30 días."],
    ])("429 con %s s: anuncia la espera y deshabilita el envío sin perder lo escrito", async (retry, message) => {
        const env = await ready();
        await reply(env, LINK, null, 429, { "Retry-After": retry });
        expect(dialog().textContent).toContain(message);
        expect(blocked(submitButton())).toBe(true);
        expect(must(dialog().querySelector("textarea")).value).toBe(REASON);
    });

    it("500: resultado desconocido, recarga la ficha y el historial antes de permitir repetir", async () => {
        const env = await ready();
        const [request] = pending(env, LINK);
        const { body, init } = failure(500);
        request.flush(body, init);
        await settle(env.fixture);
        expect(dialog().textContent).toContain("No sabemos si se envió. Revisa las solicitudes antes de repetirlo.");
        expect(blocked(submitButton())).toBe(true);
        await reply(env, ACCOUNT, supportAccount());
        expect(blocked(submitButton())).toBe(false);
    });

    it("422 mail_disabled: alerta y ficha recargada", async () => {
        const env = await ready();
        await reply(env, LINK, rejection("account", "mail_disabled"), 422);
        expect(dialog().textContent).toContain("El envío de correo está desactivado");
        expect(pending(env, ACCOUNT)).toHaveLength(1);
        expect(must(dialog().querySelector("textarea")).value).toBe(REASON);
    });

    it("400 por campo: el mensaje va bajo el motivo", async () => {
        const env = await ready();
        await reply(
            env,
            LINK,
            {
                error: {
                    code: "invalid_request",
                    message: "x",
                    details: [{ field: "reason", message: "Required." }],
                },
            },
            400,
        );
        expect(must(dialog().querySelector("zx-textarea-field")).textContent).toContain("Este campo es obligatorio.");
    });

    it("404: cierra, avisa y recarga la ficha", async () => {
        const env = await ready();
        await reply(env, LINK, null, 404);
        await closed(env);
        expect(toastMessages(env)).toContain("Esa cuenta no existe");
        expect(pending(env, ACCOUNT)).toHaveLength(1);
    });

    it("403 siendo aún administrador: cierra y recarga la ficha", async () => {
        const env = await ready();
        await reply(env, LINK, null, 403);
        await closed(env);
        env.http.expectOne(ME_URL).flush(sessionAdmin());
        await settle(env.fixture);
        expect(pending(env, ACCOUNT)).toHaveLength(1);
    });

    it("cerrar devuelve el foco al botón que abrió el diálogo", async () => {
        const env = await loaded();
        button(env, "send-link").focus();
        button(env, "send-link").click();
        await settle(env.fixture);
        press(dialog(), "Cancelar");
        await closed(env);
        await vi.waitFor(() => {
            expect(document.activeElement).toBe(button(env, "send-link"));
        });
    });
});

describe("Soporte: cambio de correo (R6, R7, R8, R21)", () => {
    it("explica las consecuencias, pide la contraseña del administrador y envía el cuerpo exacto", async () => {
        const env = await openEmail();
        const notice = must(dialog().querySelector("[data-testid=email-change-notice]")).textContent;
        for (const part of ["correo nuevo", "24 horas para cancelar", "se anula su contraseña", "Google"]) {
            expect(notice).toContain(part);
        }
        await fillEmail(env);
        await send(env);
        const requests = pending(env, CHANGE);
        expect(requests).toHaveLength(1);
        expect(requests[0].request.body).toEqual({
            newEmail: "nuevo@example.com",
            reason: REASON,
            identityVerified: true,
            currentPassword: "clave-admin-1",
        });
        requests[0].flush(supportRequest(), { status: 201, statusText: "Created" });
        await closed(env);
        expect(toastMessages(env)).toContain("Solicitud creada. nuevo@example.com debe confirmarla en 48 horas");
    });

    it("sin contraseña no muestra el campo; si el 422 la pide, aparece", async () => {
        const env = await openEmail(false);
        expect(dialog().querySelector("input[type=password]")).toBeNull();
        await fillEmail(env, null);
        await send(env);
        const [request] = pending(env, CHANGE);
        expect(request.request.body).toEqual({
            newEmail: "nuevo@example.com",
            reason: REASON,
            identityVerified: true,
        });
        const { init } = failure(422);
        request.flush(rejection("currentPassword", "current_password_required"), init);
        await settle(env.fixture);
        expect(dialog().querySelector("input[autocomplete=current-password]")).not.toBeNull();
        expect(dialog().textContent).toContain("Escribe tu contraseña actual.");
    });

    it("contraseña incorrecta: vacía solo ese campo", async () => {
        const env = await openEmail();
        await fillEmail(env, "mala-clave-1");
        await send(env);
        await reply(env, CHANGE, rejection("currentPassword", "current_password_incorrect"), 422);
        expect(must(dialog().querySelector<HTMLInputElement>("input[type=password]")).value).toBe("");
        expect(dialog().textContent).toContain("La contraseña actual no es correcta.");
        expect(dialog().textContent).not.toContain("Escribe tu contraseña actual.");
        expect(must(dialog().querySelector<HTMLInputElement>("input[type=email]")).value).toBe("nuevo@example.com");
    });

    it("422 email_unchanged: el mensaje va bajo el correo y desaparece al cambiarlo", async () => {
        const env = await openEmail();
        await fillEmail(env);
        await send(env);
        await reply(env, CHANGE, rejection("newEmail", "email_unchanged"), 422);
        const field = () => must(dialog().querySelector("zx-text-field")).textContent;
        expect(field()).toContain("Es el correo actual de la cuenta.");
        await type(env, "input[type=email]", "otro@example.com");
        expect(field()).not.toContain("Es el correo actual de la cuenta.");
    });

    it("409 sin solicitud abierta: el correo está en uso", async () => {
        const env = await openEmail();
        await fillEmail(env);
        await send(env);
        await reply(env, CHANGE, null, 409);
        await reply(env, ACCOUNT, supportAccount());
        expect(must(dialog().querySelector("zx-text-field")).textContent).toContain("Ese correo ya está en uso");
    });

    it("409 con solicitud abierta: cierra y dice «Ya hay un cambio en curso»", async () => {
        const env = await openEmail();
        await fillEmail(env);
        await send(env);
        await reply(env, CHANGE, null, 409);
        await reply(env, ACCOUNT, supportAccount({ openRequest: supportRequest() }));
        await closed(env);
        expect(toastMessages(env)).toContain("Ya hay un cambio en curso");
    });

    it("429 del freno de contraseña: anuncia la espera y conserva lo escrito", async () => {
        const env = await openEmail();
        await fillEmail(env);
        await send(env);
        await reply(env, CHANGE, null, 429, { "Retry-After": "900" });
        expect(dialog().textContent).toContain("Podrás intentarlo en 15:00.");
        expect(blocked(submitButton())).toBe(true);
    });

    it("red caída: resultado desconocido y recarga", async () => {
        const env = await openEmail();
        await fillEmail(env);
        await send(env);
        pending(env, CHANGE)[0].error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(dialog().textContent).toContain("No sabemos si se envió.");
        expect(pending(env, ACCOUNT)).toHaveLength(1);
        expect(pending(env, LIST)).toHaveLength(1);
    });
});

describe("Soporte: cierre durante el envío (R7)", () => {
    const dismissals = [
        () => {
            press(dialog(), "Cancelar");
        },
        () => {
            dialog().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        },
        () => {
            must(document.querySelector<HTMLElement>(".cdk-overlay-backdrop")).click();
        },
    ];

    it.each([
        ["enlace de contraseña", LINK],
        ["cambio de correo", CHANGE],
    ])("%s: ni «Cancelar», ni Escape, ni el fondo cierran hasta que responde", async (_name, url) => {
        const env = url === LINK ? await openLink() : await openEmail();
        if (url === LINK) {
            await type(env, "textarea", REASON);
            await check(env);
        } else {
            await fillEmail(env);
        }
        await send(env);
        for (const dismiss of dismissals) {
            dismiss();
        }
        await sleep(250);
        await settle(env.fixture);
        expect(TestBed.inject(Dialog).openDialogs).toHaveLength(1);
        await reply(env, url, supportRequest(), 201);
        await closed(env);
        expect(pending(env, ACCOUNT)).toHaveLength(1);
        expect(toastMessages(env)).toHaveLength(1);
    });

    it("sin envío en curso, Escape cierra", async () => {
        const env = await openLink();
        dismissals[1]();
        await closed(env);
        env.http.expectNone(LINK);
    });
});
