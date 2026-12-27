import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { ApiClient, describeApiError, toApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { buttonClasses, ButtonComponent } from "@app/shared/button/button.component";
import { Countdown } from "@app/shared/countdown/countdown";
import { ToastService } from "@app/shared/toast/toast.service";
import { firstValueFrom } from "rxjs";
import { ACCOUNT_TEXTS } from "@app/shared/account/account-texts";
import { LinkPageComponent } from "@app/shared/link-page/link-page.component";
import { focusTitleOnChange, takeLinkToken } from "@app/shared/link-page/link-page";
import { injectReloadUser } from "@app/shared/account/reload-user";
import { ResendVerificationComponent } from "@app/shared/account/resend-verification.component";

type State = "loading" | "confirming" | "verified" | "invalid" | "limited" | "failed";

const DEFAULT_RETRY_SECONDS = 60;
const TITLES: Record<State, string> = {
    loading: ACCOUNT_TEXTS.loading,
    confirming: ACCOUNT_TEXTS.confirming,
    verified: ACCOUNT_TEXTS.verifiedTitle,
    invalid: ACCOUNT_TEXTS.invalidTitle,
    limited: ACCOUNT_TEXTS.limitedTitle,
    failed: ACCOUNT_TEXTS.failedTitle,
};

@Component({
    selector: "zx-verify-email-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent, LinkPageComponent, ResendVerificationComponent, RouterLink],
    host: { class: "block" },
    template: `
        <zx-link-page>
            <h1
                id="link-title"
                tabindex="-1"
                class="font-headline text-headline-md text-on-surface text-balance focus:outline-none"
                aria-live="polite"
            >
                {{ titles[state()] }}
            </h1>
            @switch (state()) {
                @case ("verified") {
                    <p class="text-body-md text-on-surface-variant">{{ texts.verifiedBody }}</p>
                    <a [class]="primary" routerLink="/acceso">{{ texts.signIn }}</a>
                }
                @case ("invalid") {
                    <p class="text-body-md text-on-surface-variant text-pretty">
                        {{ texts.invalidBody }}
                        @if (missing) {
                            {{ texts.reopen }}
                        }
                    </p>
                    @if (auth.user(); as user) {
                        @if (user.emailVerified) {
                            <a [class]="primary" routerLink="/">{{ texts.goHome }}</a>
                        } @else {
                            <zx-resend-verification />
                        }
                    } @else {
                        <a [class]="primary" routerLink="/acceso">{{ texts.signIn }}</a>
                    }
                }
                @case ("limited") {
                    @if (wait.active()) {
                        <p class="text-body-md text-on-surface-variant" role="status">
                            {{ texts.tooMany }}
                            <span class="tabular-nums" aria-live="off" data-testid="retry-clock">{{
                                wait.clock()
                            }}</span>.
                        </p>
                    } @else {
                        <button zxButton type="button" (click)="confirm()">{{ texts.retry }}</button>
                    }
                }
                @case ("failed") {
                    <p class="text-body-md text-on-surface-variant" role="alert">{{ failure() }}</p>
                    <button zxButton type="button" (click)="confirm()">{{ texts.retry }}</button>
                }
                @default {
                    <div
                        role="progressbar"
                        [attr.aria-label]="titles[state()]"
                        class="h-1 w-full overflow-hidden rounded-full bg-surface-container"
                    >
                        <div class="zx-indeterminate h-full w-2/5 rounded-full bg-primary"></div>
                    </div>
                }
            }
        </zx-link-page>
    `,
})
export class VerifyEmailPageComponent {
    private readonly api = inject(ApiClient);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    protected readonly auth = inject(AuthService);
    private readonly reload = injectReloadUser();

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly titles = TITLES;
    protected readonly primary = buttonClasses("primary");
    protected readonly state = signal<State>("loading");
    protected readonly failure = signal("");
    protected readonly wait = new Countdown(inject(DestroyRef));
    private readonly link = takeLinkToken();
    protected readonly missing = this.link.token === null;

    constructor() {
        focusTitleOnChange(this.state);
        void this.start();
    }

    protected async confirm(): Promise<void> {
        const token = this.link.token;
        if (token === null) {
            this.state.set("invalid");
            return;
        }
        this.state.set("confirming");
        try {
            await firstValueFrom(this.api.post("/auth/email-verification/confirm", { body: { token } }));
        } catch (caught) {
            const error = toApiError(caught);
            if (error.status === 400 || error.status === 422) {
                this.state.set("invalid");
            } else if (error.status === 429) {
                this.wait.start(error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS);
                this.state.set("limited");
            } else {
                this.failure.set(describeApiError(error));
                this.state.set("failed");
            }
            return;
        }
        await this.finish();
    }

    private async start(): Promise<void> {
        await this.link.cleaned;
        await this.auth.ready;
        await this.confirm();
    }

    private async finish(): Promise<void> {
        const user = this.auth.user();
        if (!user) {
            this.state.set("verified");
            return;
        }
        // El enlace puede ser de otra cuenta: manda lo que diga el servidor sobre la de la sesión.
        await this.reload().catch(() => {
            this.auth.updateUser({ ...user, emailVerified: true });
        });
        this.toasts.show({ variant: "success", message: ACCOUNT_TEXTS.verifiedToast });
        await this.router.navigateByUrl("/", { replaceUrl: true });
    }
}
