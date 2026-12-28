import { DestroyRef, Directive, computed, inject, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { SupportApi } from "@app/core/account-support/support-api.service";
import { describeApiError, toApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ACCOUNT_TEXTS } from "@app/shared/account/account-texts";
import { ButtonComponent, buttonClasses } from "@app/shared/button/button.component";
import { Countdown } from "@app/shared/countdown/countdown";
import { LinkPageComponent } from "@app/shared/link-page/link-page.component";
import { focusTitleOnChange, takeLinkToken } from "@app/shared/link-page/link-page";
import { leaveItem } from "@app/shared/overlay/pane-animation";
import { firstValueFrom, type Observable } from "rxjs";

export type EmailChangeState = "ready" | "sending" | "done" | "conflict" | "invalid" | "limited" | "failed";

const DEFAULT_RETRY_SECONDS = 60;

export const EMAIL_CHANGE_LINK_IMPORTS = [ButtonComponent, LinkPageComponent, RouterLink];

export const EMAIL_CHANGE_LINK_TEMPLATE = `
    <zx-link-page>
        <h1
            id="link-title"
            tabindex="-1"
            class="font-headline text-headline-md text-on-surface text-balance focus:outline-none"
            aria-live="polite"
        >
            {{ title() }}
        </h1>
        <div class="grid">
            @for (current of [state()]; track current.toString()) {
            <div
                class="zx-content-in flex min-w-0 flex-col gap-gutter-md [grid-area:1/1]"
                [attr.data-state]="current"
                (animate.leave)="leave($event)"
            >
                @switch (current) {
                    @case ("done") {
                        @for (line of doneLines(); track line) {
                            <p class="text-body-md text-on-surface-variant text-pretty">{{ line }}</p>
                        }
                    }
                    @case ("conflict") {
                        <p class="text-body-md text-on-surface-variant text-pretty">{{ texts.conflictBody }}</p>
                    }
                    @case ("invalid") {
                        <p class="text-body-md text-on-surface-variant text-pretty">
                            {{ account.invalidBody }}
                            @if (missing) {
                                {{ account.reopen }}
                            }
                            @if (maybeDone()) {
                                <span data-testid="maybe-done">{{ texts.maybeDone }}</span>
                            }
                        </p>
                    }
                    @case ("limited") {
                        @if (wait.active()) {
                            <p class="text-body-md text-on-surface-variant" role="status">
                                {{ account.tooMany }}
                                <span class="tabular-nums" aria-live="off" data-testid="retry-clock">{{
                                    wait.clock()
                                }}</span>.
                            </p>
                        } @else {
                            <button zxButton type="button" (click)="send()">{{ account.retry }}</button>
                        }
                    }
                    @case ("failed") {
                        <p class="text-body-md text-on-surface-variant" role="alert">{{ failure() }}</p>
                        <button zxButton type="button" (click)="send()">{{ account.retry }}</button>
                    }
                    @case ("sending") {
                        <div
                            role="progressbar"
                            [attr.aria-label]="title()"
                            class="h-1 w-full overflow-hidden rounded-full bg-surface-container"
                        >
                            <div class="zx-indeterminate h-full w-2/5 rounded-full bg-primary"></div>
                        </div>
                    }
                    @default {
                        <p class="text-body-md text-on-surface-variant text-pretty">{{ texts.readyBody }}</p>
                        <button zxButton type="button" (click)="send()">{{ texts.action }}</button>
                    }
                }
                @if (current === "done" || current === "conflict" || current === "invalid") {
                    <a [class]="primary" [routerLink]="auth.isAuthenticated() ? '/' : '/acceso'">{{
                        auth.isAuthenticated() ? account.goHome : account.signIn
                    }}</a>
                }
            </div>
            }
        </div>
    </zx-link-page>
`;

export interface EmailChangeLinkTexts {
    readyTitle: string;
    readyBody: string;
    action: string;
    sendingTitle: string;
    doneTitle: string;
    failedTitle: string;
    conflictTitle: string;
    conflictBody: string;
    maybeDone: string;
}

@Directive()
export abstract class EmailChangeLinkPage<T> {
    protected readonly api = inject(SupportApi);
    protected readonly auth = inject(AuthService);

    protected abstract readonly texts: EmailChangeLinkTexts;
    protected abstract request(token: string): Observable<T>;
    protected abstract linesFor(result: T): readonly string[];

    protected readonly account = ACCOUNT_TEXTS;
    protected readonly leave = leaveItem;
    protected readonly primary = buttonClasses("primary");
    protected readonly wait = new Countdown(inject(DestroyRef));
    protected readonly failure = signal("");
    protected readonly doneLines = signal<readonly string[]>([]);
    // Tras un resultado desconocido, un enlace gastado puede significar que aquel intento sí llegó.
    private readonly unknownResult = signal(false);
    private readonly refused = signal(false);
    protected readonly maybeDone = computed(() => this.unknownResult() && this.refused());

    private readonly link = takeLinkToken();
    protected readonly missing = this.link.token === null;
    protected readonly state = signal<EmailChangeState>(this.missing ? "invalid" : "ready");
    protected readonly title = computed(() => {
        const titles: Record<EmailChangeState, string> = {
            ready: this.texts.readyTitle,
            sending: this.texts.sendingTitle,
            done: this.texts.doneTitle,
            conflict: this.texts.conflictTitle,
            invalid: ACCOUNT_TEXTS.invalidTitle,
            limited: ACCOUNT_TEXTS.limitedTitle,
            failed: this.texts.failedTitle,
        };
        return titles[this.state()];
    });

    constructor() {
        focusTitleOnChange(this.state);
    }

    protected async send(): Promise<void> {
        const token = this.link.token;
        if (token === null || this.state() === "sending") {
            return;
        }
        this.state.set("sending");
        await this.link.cleaned;
        let result: T;
        try {
            result = await firstValueFrom(this.request(token));
        } catch (caught) {
            const error = toApiError(caught);
            if (error.status === 400 || error.status === 422) {
                this.refused.set(true);
                this.state.set("invalid");
            } else if (error.status === 409) {
                this.state.set("conflict");
            } else if (error.status === 429) {
                this.wait.start(error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS);
                this.state.set("limited");
            } else {
                this.unknownResult.set(true);
                this.failure.set(describeApiError(error));
                this.state.set("failed");
            }
            return;
        }
        this.doneLines.set(this.linesFor(result));
        this.state.set("done");
    }
}
