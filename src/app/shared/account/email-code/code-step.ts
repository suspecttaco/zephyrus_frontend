import { afterNextRender, computed, inject, Injector, signal } from "@angular/core";
import { requiredError, validate, type FieldTree, type SchemaPath } from "@angular/forms/signals";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { accountRejectionOf } from "../account-rejection-of";
import { injectReloadUser } from "../reload-user";
import { EmailCodeRequest, type CodePurpose } from "./email-code-request.service";
import { CODE_PATTERN, CODE_TEXTS, currentPasswordProblem } from "./email-code-texts";

export interface CodeStepForm {
    readonly purpose: CodePurpose;
    readonly code: () => FieldTree<string>;
    // null en una cuenta sin contraseña: no hay campo que enviar ni que exigir.
    readonly currentPassword: () => FieldTree<string> | null;
    // Falso si la vista dejó de necesitar el paso mientras llegaba la respuesta.
    readonly wanted?: () => boolean;
}

export function requireCode(path: SchemaPath<string>, request: EmailCodeRequest): void {
    validate(path, ({ value }) => {
        if (!request.active() || CODE_PATTERN.test(value())) {
            return undefined;
        }
        const missing = request.demanded() && value() === "";
        return requiredError({ message: missing ? CODE_TEXTS.missing : CODE_TEXTS.incomplete });
    });
}

// Lo que todo formulario con código hace igual alrededor de su propio envío.
export function injectCodeStep(form: CodeStepForm) {
    const request = inject(EmailCodeRequest);
    const injector = inject(Injector);
    const auth = inject(AuthService);
    const reload = injectReloadUser();
    const refused = signal(false);

    const refuse = (): void => {
        refused.set(true);
        // Si la lectura falla, el aviso se queda hasta el siguiente envío.
        void reload().then(
            () => {
                refused.set(false);
            },
            () => undefined,
        );
    };

    const show = (step: { sent?: boolean; demanded?: boolean } = {}): void => {
        // El envío anterior marcó todos los campos como tocados; el que aparece no debe nacer en error.
        form.code()().reset("");
        request.open(step);
        afterNextRender(
            () => {
                if (step.demanded) {
                    form.code()().markAsTouched();
                }
                form.code()().focusBoundControl();
            },
            { injector },
        );
    };

    const resend = async (): Promise<void> => {
        if (request.sending() || request.cooldown(form.purpose).active()) {
            return;
        }
        request.resendError.set(null);
        request.announcement.set("");
        const password = form.currentPassword();
        if (password && password().value() === "") {
            password().markAsTouched();
            password().focusBoundControl();
            return;
        }
        const outcome = await request.request(form.purpose, password ? password().value() : null);
        if (form.wanted?.() === false) {
            return;
        }
        if (outcome === "sent") {
            form.code()().reset("");
            request.open({ sent: true });
            request.announcement.set(CODE_TEXTS.resent);
        } else if (outcome === "not_required") {
            request.close();
        } else if (outcome instanceof ApiError) {
            const reason = accountRejectionOf(outcome);
            if (reason === "email_not_verified") {
                refuse();
                return;
            }
            const problem = currentPasswordProblem(reason);
            request.resendError.set(problem ?? describeApiError(outcome));
            if (problem !== null) {
                password?.().focusBoundControl();
            }
        }
    };

    return {
        cooldown: computed(() => request.cooldown(form.purpose)),
        // Solo bloquea antes del paso: con el campo a la vista se puede cambiar con un código anterior.
        limited: computed(() => !request.active() && request.limited(form.purpose)),
        notVerified: computed(() => refused() || auth.user()?.emailVerified === false),
        show,
        refuse,
        resend,
        restart(): void {
            refused.set(false);
            request.resendError.set(null);
        },
        forget(): void {
            refused.set(false);
            request.close();
        },
    };
}
