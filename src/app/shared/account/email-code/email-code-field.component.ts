import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { AlertComponent } from "../../alert/alert.component";
import { ButtonComponent } from "../../button/button.component";
import { FieldBase } from "../../form-field/field-base";
import { ACCOUNT_TEXTS } from "../account-texts";
import type { EmailCooldown } from "../email-cooldown.service";
import { CODE_LENGTH, CODE_TEXTS } from "./email-code-texts";
import { EmailCodeWaitComponent } from "./email-code-wait.component";

@Component({
    selector: "zx-email-code-field",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, EmailCodeWaitComponent],
    template: `
        <label data-field-label [for]="inputId" class="font-label text-label-lg text-on-surface">{{ label() }}</label>
        <input
            #control
            [id]="inputId"
            [class]="inputClasses().replace('font-body text-body-md', 'font-mono text-mono-md tracking-[0.3em]')"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            [value]="value()"
            [disabled]="disabled()"
            [attr.aria-invalid]="showErrors() ? 'true' : null"
            [attr.aria-describedby]="describedBy()"
            [class.zx-field-shake]="shaking()"
            (animationend)="shaking.set(false)"
            (input)="onInput($event)"
            (blur)="touch.emit()"
        />
        @if (showErrors()) {
            @for (key of [messageKey()]; track key) {
                <ul [id]="errorsId" class="zx-error-msg m-0 flex list-none flex-col gap-gutter-xs p-0">
                    @for (message of messages(); track message) {
                        <li class="font-label text-label-md text-error flex items-start gap-gutter-xs">
                            <span class="material-symbols-outlined text-title-md shrink-0" aria-hidden="true"
                                >error</span
                            >
                            <span>{{ message }}</span>
                        </li>
                    }
                </ul>
            }
        }
        <div class="flex flex-col gap-gutter-xs font-label text-label-md text-on-surface-variant" aria-live="polite">
            @if (sent()) {
                <p class="text-pretty text-on-surface [overflow-wrap:anywhere]">{{ texts.sent(email()) }}</p>
            }
            <p class="sr-only">{{ announcement() }}</p>
        </div>
        @if (error(); as message) {
            <zx-alert variant="error">{{ message }}</zx-alert>
        }
        <zx-email-code-wait [cooldown]="cooldown()" />
        @if (cooldown().kind() === "sent") {
            @if (cooldown().active()) {
                <p class="font-label text-label-md text-on-surface-variant">
                    {{ account.resendIn }}
                    <span class="tabular-nums" data-testid="code-clock">{{ cooldown().countdown.clock() }}</span>.
                </p>
            } @else {
                <p class="sr-only" aria-live="polite">{{ cooldown().countdown.announcement() }}</p>
            }
        }
        <button
            zxButton
            [bare]="true"
            type="button"
            class="min-h-11 self-start rounded text-left font-label text-label-lg text-primary underline underline-offset-4 aria-disabled:text-on-surface-variant aria-disabled:no-underline"
            data-testid="resend-code"
            [blocked]="cooldown().active()"
            [loading]="sending()"
            [loadingLabel]="texts.sending"
            (click)="resend.emit()"
        >
            {{ sent() ? texts.resend : texts.ask }}
        </button>
    `,
})
export class EmailCodeFieldComponent extends FieldBase {
    readonly email = input.required<string>();
    readonly cooldown = input.required<EmailCooldown>();
    readonly sent = input(false);
    readonly sending = input(false);
    readonly error = input<string | null>(null);
    readonly announcement = input("");
    readonly resend = output();

    protected readonly texts = CODE_TEXTS;
    protected readonly account = ACCOUNT_TEXTS;

    override focus(options?: FocusOptions): void {
        super.focus(options);
        this.control().nativeElement.select();
    }

    // Sin maxlength: recortaría un pegado con espacios antes de sanearlo.
    protected override onInput(event: Event): void {
        const input = event.target as HTMLInputElement;
        const digits = input.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
        input.value = digits;
        this.value.set(digits);
    }
}
