import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    linkedSignal,
    output,
    signal,
} from "@angular/core";
import { form, FormField, required, submit } from "@angular/forms/signals";
import { ApiClient, describeApiError } from "@app/core/api";
import { ACCOUNT_TEXTS } from "@app/shared/account/account-texts";
import { EmailCooldowns } from "@app/shared/account/email-cooldown.service";
import { EmailSendStatusComponent } from "@app/shared/account/email-send-status.component";
import { requestEmail } from "@app/shared/account/request-email";
import { AlertComponent, ButtonComponent, bindServerErrors, TextFieldComponent } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { AUTH_TEXTS, LOGIN_MESSAGES } from "./auth-texts";

@Component({
    selector: "zx-recover-form",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, EmailSendStatusComponent, FormField, TextFieldComponent],
    template: `
        <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
            @if (formError(); as message) {
                <zx-alert variant="error">{{ message }}</zx-alert>
            }
            <zx-text-field
                label="Correo electrónico"
                type="email"
                autocomplete="username"
                placeholder="tu@correo.com"
                [formField]="recoverForm.email"
            />
            @if (!otherEmail()) {
                <zx-email-send-status [cooldown]="cooldown" [sentText]="texts.recoverySent" />
            }
            <button
                zxButton
                type="submit"
                [blocked]="waiting()"
                [loading]="recoverForm().submitting()"
                [loadingLabel]="texts.resending"
            >
                {{ cooldown.kind() === "sent" && !otherEmail() ? texts.sendAgain : "Enviar enlace" }}
            </button>
            <button
                type="button"
                class="inline-flex min-h-11 items-center self-center rounded px-gutter-sm font-label text-label-lg text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                (click)="back.emit(model().email)"
            >
                Volver a iniciar sesión
            </button>
        </form>
    `,
})
export class RecoverFormComponent {
    private readonly api = inject(ApiClient);

    readonly initialEmail = input("");
    readonly back = output<string>();

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly cooldown = inject(EmailCooldowns).get("reset", null);
    protected readonly formError = signal<string | null>(null);
    protected readonly model = linkedSignal(() => ({ email: this.initialEmail() }));
    protected readonly recoverForm = form(this.model, (path) => {
        required(path.email, { message: AUTH_TEXTS.emailRequired });
    });
    // La espera tras un envío es de esa dirección: corregir un correo mal escrito no obliga a esperar.
    protected readonly otherEmail = computed(
        () =>
            this.cooldown.kind() === "sent" &&
            this.cooldown.sentTo !== null &&
            this.model().email.trim() !== this.cooldown.sentTo,
    );
    protected readonly waiting = computed(() => this.cooldown.active() && !this.otherEmail());

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.waiting()) {
            return;
        }
        this.formError.set(null);
        const succeeded = await submit(this.recoverForm, {
            action: async () => this.attempt(),
            onInvalid: () => {
                this.recoverForm.email().focusBoundControl();
            },
        });
        if (!succeeded) {
            this.recoverForm.email().focusBoundControl();
        }
    }

    private async attempt() {
        const email = this.model().email.trim();
        this.cooldown.sentTo = email;
        const error = await requestEmail(this.cooldown, () =>
            firstValueFrom(this.api.post("/auth/password-recovery", { body: { email } })),
        );
        if (error?.status === 400 && error.details.length > 0) {
            return bindServerErrors(error, this.recoverForm, LOGIN_MESSAGES).errors;
        }
        this.formError.set(error && describeApiError(error));
        return undefined;
    }
}
