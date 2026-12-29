import { ChangeDetectionStrategy, Component, inject, input, signal } from "@angular/core";
import { form, FormField, required, submit, validate, requiredError } from "@angular/forms/signals";
import { Router } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService, safeReturnUrl } from "@app/core/auth";
import {
    AlertComponent,
    ButtonComponent,
    CheckboxComponent,
    bindServerErrors,
    PasswordFieldComponent,
    TextFieldComponent,
} from "@app/shared";
import { AUTH_TEXTS, REGISTER_MESSAGES } from "./auth-texts";
import { focusFirstInvalid } from "./form-focus";
import { GoogleAccessComponent } from "./google-access.component";

@Component({
    selector: "zx-register-form",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        CheckboxComponent,
        FormField,
        GoogleAccessComponent,
        PasswordFieldComponent,
        TextFieldComponent,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-google-access
            mode="register"
            [remember]="model().remember"
            [returnTo]="returnTo()"
            [blocked]="registerForm().submitting()"
            [(leaving)]="leaving"
        />
        <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
            @if (formError(); as message) {
                <zx-alert variant="error">{{ message }}</zx-alert>
            }
            <zx-text-field
                label="Nombre completo"
                autocomplete="name"
                placeholder="Ej. Ana Gómez"
                [formField]="registerForm.name"
            />
            <zx-text-field
                label="Correo electrónico"
                type="email"
                autocomplete="username"
                placeholder="tu@correo.com"
                [formField]="registerForm.email"
            />
            <zx-password-field
                label="Contraseña"
                autocomplete="new-password"
                placeholder="••••••••"
                [hint]="texts.passwordHint"
                [formField]="registerForm.password"
            />
            <zx-checkbox [label]="texts.remember" [hint]="texts.rememberHint" [formField]="registerForm.remember" />
            <button
                zxButton
                type="submit"
                [loading]="registerForm().submitting()"
                [blocked]="leaving()"
                loadingLabel="Creando cuenta…"
            >
                Crear cuenta en Zaldeo
            </button>
        </form>
    `,
})
export class RegisterFormComponent {
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);

    readonly returnTo = input<string | null>(null);

    protected readonly texts = AUTH_TEXTS;
    protected readonly formError = signal<string | null>(null);
    protected readonly leaving = signal(false);
    protected readonly model = signal({ name: "", email: "", password: "", remember: false });
    protected readonly registerForm = form(this.model, (path) => {
        validate(path.name, ({ value }) =>
            value().trim() === "" ? requiredError({ message: AUTH_TEXTS.nameRequired }) : undefined,
        );
        required(path.email, { message: AUTH_TEXTS.emailRequired });
        required(path.password, { message: AUTH_TEXTS.newPasswordRequired });
    });

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.leaving()) {
            return;
        }
        this.formError.set(null);
        const succeeded = await submit(this.registerForm, {
            action: async () => this.attempt(),
            onInvalid: () => {
                focusFirstInvalid(this.registerForm);
            },
        });
        if (!succeeded) {
            focusFirstInvalid(this.registerForm);
        }
    }

    private async attempt() {
        const { name, email, password, remember } = this.model();
        try {
            await this.auth.register({ name, email, password, remember });
        } catch (error) {
            return this.handleError(error);
        }
        await this.router.navigateByUrl(safeReturnUrl(this.returnTo()) ?? "/", { replaceUrl: true });
        return undefined;
    }

    private handleError(error: unknown) {
        if (!(error instanceof ApiError)) {
            this.formError.set(describeApiError(error));
            return undefined;
        }
        if (error.status === 429 && error.code === "too_many_requests") {
            this.formError.set(AUTH_TEXTS.registerThrottled(error.retryAfterSeconds));
            return undefined;
        }
        if (error.status === 409) {
            return [{ kind: "server", fieldTree: this.registerForm.email, message: AUTH_TEXTS.emailTaken }];
        }
        if (error.status === 400 && error.details.length > 0) {
            const bound = bindServerErrors(error, this.registerForm, REGISTER_MESSAGES);
            if (bound.unbound.length > 0) {
                this.formError.set(describeApiError(error));
            }
            return bound.errors;
        }
        this.formError.set(describeApiError(error));
        return undefined;
    }
}
