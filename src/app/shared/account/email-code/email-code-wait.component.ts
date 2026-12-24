import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { AlertComponent } from "../../alert/alert.component";
import { formatCountdown } from "../../countdown/countdown";
import { ACCOUNT_TEXTS } from "../account-texts";
import type { EmailCooldown } from "../email-cooldown.service";
import { CODE_TEXTS } from "./email-code-texts";

export function formatWait(seconds: number): string {
    if (seconds < 3600) {
        return formatCountdown(seconds);
    }
    const minutes = Math.ceil(seconds / 60);
    return `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} min`;
}

@Component({
    selector: "zx-email-code-wait",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent],
    host: { class: "flex flex-col gap-gutter-xs empty:hidden" },
    template: `
        @if (cooldown().kind() === "limited") {
            @if (cooldown().active()) {
                <zx-alert variant="error" icon="lock_clock">
                    {{ texts.tooMany }}
                    <span class="tabular-nums" aria-live="off" data-testid="code-wait">{{ clock() }}</span>.
                </zx-alert>
                @if (offer()) {
                    <button
                        type="button"
                        class="inline-flex min-h-11 items-center self-start rounded text-left font-label text-label-lg text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        (click)="opened.emit()"
                    >
                        {{ haveCode }}
                    </button>
                }
            } @else {
                <p class="sr-only" aria-live="polite">{{ cooldown().countdown.announcement() }}</p>
            }
        }
    `,
})
export class EmailCodeWaitComponent {
    readonly cooldown = input.required<EmailCooldown>();
    readonly offer = input(false);
    readonly opened = output();

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly haveCode = CODE_TEXTS.haveCode;
    protected readonly clock = computed(() => formatWait(this.cooldown().countdown.remaining()));
}
