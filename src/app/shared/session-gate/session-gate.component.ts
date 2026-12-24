import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    computed,
    effect,
    inject,
    signal,
    viewChild,
} from "@angular/core";
import { AuthService } from "@app/core/auth";
import { ButtonComponent } from "../button/button.component";
import { SESSION_GATE_SLOW_MS, SESSION_GATE_TEXTS } from "./session-gate-texts";

@Component({
    selector: "zx-session-gate",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent],
    host: {
        class:
            "zx-content-in fixed inset-0 z-50 flex flex-col items-center justify-center gap-gutter-lg overflow-y-auto " +
            "bg-background px-gutter-lg text-center text-on-background " +
            "pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]",
    },
    template: `
        <div class="flex items-center gap-gutter-sm">
            <span
                class="bg-primary font-headline text-title-lg text-on-primary flex size-10 items-center justify-center rounded"
                aria-hidden="true"
                >Z</span
            >
            <span class="font-headline text-headline-md text-on-surface tracking-tight">{{ texts.brand }}</span>
        </div>
        <div class="flex w-full max-w-sm flex-col items-center gap-gutter-md">
            <div role="status" aria-live="polite">
                @for (view of [content()]; track view.title) {
                    <div class="zx-error-msg flex flex-col gap-gutter-xs">
                        <p class="font-label text-title-md text-on-surface">{{ view.title }}</p>
                        @if (view.body) {
                            <p class="font-body text-body-md text-on-surface-variant text-pretty">{{ view.body }}</p>
                        }
                    </div>
                }
            </div>
            @if (unreachable()) {
                <button #retry zxButton type="button" (click)="onRetry()">{{ texts.retry }}</button>
            } @else {
                <div
                    role="progressbar"
                    [attr.aria-label]="content().title"
                    class="bg-surface-container h-1 w-40 overflow-hidden rounded-full"
                >
                    <div class="zx-indeterminate bg-primary h-full w-2/5 rounded-full"></div>
                </div>
            }
        </div>
    `,
})
export class SessionGateComponent {
    private readonly auth = inject(AuthService);
    private readonly retryButton = viewChild<string, ElementRef<HTMLButtonElement>>("retry", { read: ElementRef });
    private readonly slow = signal(false);

    protected readonly texts = SESSION_GATE_TEXTS;
    protected readonly unreachable = computed(() => this.auth.restorePhase() === "unreachable");
    protected readonly content = computed(() =>
        this.unreachable() ? this.texts.unreachable : this.slow() ? this.texts.waking : this.texts.opening,
    );

    constructor() {
        effect((onCleanup) => {
            if (this.auth.restorePhase() !== "restoring") {
                return;
            }
            this.slow.set(false);
            const timer = setTimeout(() => {
                this.slow.set(true);
            }, SESSION_GATE_SLOW_MS);
            onCleanup(() => {
                clearTimeout(timer);
            });
        });
        effect(() => {
            this.retryButton()?.nativeElement.focus();
        });
    }

    protected onRetry(): void {
        void this.auth.retryRestore();
    }
}
