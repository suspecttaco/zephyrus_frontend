import { DOCUMENT } from "@angular/common";
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    ElementRef,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { CONNECTION_TEXTS, ConnectionMonitor, type ConnectionPhase } from "@app/core/connection";
import { ButtonComponent } from "../button/button.component";

type View = Exclude<ConnectionPhase, "ok"> | "slow";

const TONES: Record<View, string> = {
    reconnecting: "bg-warning-container text-on-warning-container border-b border-outline-variant",
    "gave-up": "bg-warning-container text-on-warning-container border-b border-outline-variant",
    slow: "bg-warning-container text-on-warning-container border-b border-outline-variant",
    "database-down": "bg-error-container text-on-error-container",
    recovered: "bg-surface-container-low text-on-surface border-b border-outline-variant",
};

const ICONS: Record<View, string> = {
    reconnecting: "cloud_off",
    "gave-up": "cloud_off",
    slow: "cloud_off",
    "database-down": "database",
    recovered: "check_circle",
};

const OFFSET_VAR = "--zx-connection-offset";

@Component({
    selector: "zx-connection-banner",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent],
    host: { class: "pointer-events-none fixed inset-x-0 top-0 z-40 block" },
    template: `
        @if (current(); as view) {
            <div
                class="pointer-events-auto grid grid-rows-[1fr]"
                [class.zx-connection-in]="!leaving()"
                [class.zx-connection-out]="leaving()"
                (animationend)="onAnimationEnd($event)"
            >
                <section
                    class="min-h-0 overflow-hidden"
                    role="status"
                    aria-live="polite"
                    [attr.aria-label]="texts.region"
                    data-testid="connection-banner"
                    [attr.data-phase]="view"
                >
                    <div
                        class="flex flex-wrap items-center gap-gutter-sm px-gutter-md py-gutter-sm pt-[max(0.5rem,env(safe-area-inset-top))] lg:px-gutter-xl"
                        [class]="tone()"
                    >
                        <div #body class="zx-error-msg flex min-w-0 flex-1 basis-64 items-start gap-gutter-sm">
                            <span class="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">{{
                                icon()
                            }}</span>
                            <div class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                                <p class="font-label text-label-lg">{{ content().title }}</p>
                                <p class="font-body text-body-sm">{{ content().body }}</p>
                                @if (waking() || view === "slow") {
                                    <div
                                        role="progressbar"
                                        [attr.aria-label]="texts.waking.title"
                                        class="h-1 w-full overflow-hidden rounded-full bg-surface-container"
                                    >
                                        <div class="zx-indeterminate h-full w-2/5 rounded-full bg-warning"></div>
                                    </div>
                                }
                            </div>
                        </div>
                        @if (view === "recovered") {
                            <button zxButton variant="secondary" type="button" (click)="refresh()">
                                <span class="material-symbols-outlined text-title-md" aria-hidden="true">refresh</span>
                                {{ texts.refreshView }}
                            </button>
                        } @else if (view !== "slow") {
                            <button
                                zxButton
                                variant="secondary"
                                type="button"
                                [loading]="waking()"
                                [loadingLabel]="texts.retry"
                                [disabled]="waking()"
                                (click)="retry()"
                            >
                                <span class="material-symbols-outlined text-title-md" aria-hidden="true">refresh</span>
                                {{ texts.retry }}
                            </button>
                        }
                    </div>
                </section>
            </div>
        }
    `,
})
export class ConnectionBannerComponent {
    private readonly monitor = inject(ConnectionMonitor);
    private readonly document = inject(DOCUMENT);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

    private readonly body = viewChild<ElementRef<HTMLElement>>("body");

    protected readonly texts = CONNECTION_TEXTS;
    protected readonly waking = this.monitor.waking;
    protected readonly current = signal<View | null>(null);
    protected readonly leaving = signal(false);
    protected readonly tone = computed(() => {
        const view = this.current();
        return view === null ? "" : this.waking() ? TONES.reconnecting : TONES[view];
    });
    protected readonly icon = computed(() => ICONS[this.current() ?? "reconnecting"]);
    protected readonly content = computed(() => {
        const view = this.current();
        if (view !== null && this.waking()) {
            return this.texts.waking;
        }
        switch (view) {
            case "database-down":
                return this.texts.databaseDown;
            case "gave-up":
                return this.texts.gaveUp;
            case "recovered":
                return this.texts.recovered;
            case "slow":
                return this.texts.slow;
            default:
                return this.texts.reconnecting;
        }
    });

    constructor() {
        effect(() => {
            const phase = this.monitor.phase();
            const view = phase !== "ok" ? phase : this.monitor.slow() ? "slow" : null;
            untracked(() => {
                if (view !== null) {
                    this.current.set(view);
                    this.leaving.set(false);
                } else if (this.current() !== null) {
                    this.leaving.set(true);
                }
            });
        });
        let shown: string | null = null;
        effect(() => {
            const title = this.content().title;
            const element = this.body()?.nativeElement;
            if (element && shown !== null && shown !== title) {
                // Se reinicia la animación de entrada para que cada cambio de estado se note sin recrear el nodo.
                element.classList.remove("zx-error-msg");
                element.getBoundingClientRect();
                element.classList.add("zx-error-msg");
            }
            shown = element ? title : null;
        });
        this.publishOffset(0);
        if (typeof ResizeObserver !== "undefined") {
            const observer = new ResizeObserver(() => {
                this.publishOffset(this.host.getBoundingClientRect().height);
            });
            observer.observe(this.host);
            inject(DestroyRef).onDestroy(() => {
                observer.disconnect();
                this.publishOffset(0);
            });
        }
    }

    protected retry(): void {
        this.monitor.manualRetry();
    }

    protected refresh(): void {
        this.monitor.reloadView();
    }

    protected onAnimationEnd(event: AnimationEvent): void {
        if (this.leaving() && event.target === event.currentTarget) {
            this.current.set(null);
            this.leaving.set(false);
            this.publishOffset(0);
        }
    }

    private publishOffset(height: number): void {
        this.document.documentElement.style.setProperty(OFFSET_VAR, `${String(Math.round(height))}px`);
    }
}
