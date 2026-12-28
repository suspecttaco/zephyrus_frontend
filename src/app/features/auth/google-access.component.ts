import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, model, signal } from "@angular/core";
import { GoogleProviders } from "@app/core/auth/google-providers";
import { GoogleSignIn, type GoogleFlow } from "@app/core/auth/google-sign-in";
import { AlertComponent, leaveItem } from "@app/shared";
import { GOOGLE_BUTTON_TEXTS, GoogleButtonComponent } from "@app/shared/google-button/google-button.component";
import { GOOGLE_ACCESS_TEXTS } from "./google-texts";

@Component({
    selector: "zx-google-access",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, GoogleButtonComponent],
    host: {
        class: "block empty:hidden",
        // «Atrás» desde Google restaura la página tal cual se dejó, con el botón cargando.
        "(window:pageshow)": "onPageShow($event)",
    },
    template: `
        @if (available()) {
            <div class="zx-content-in flex flex-col gap-gutter-lg" (animate.leave)="leave($event)">
                @if (failed()) {
                    <zx-alert class="zx-content-in">{{ texts.unreachable }}</zx-alert>
                }
                <zx-google-button [label]="label()" [loading]="leaving()" [blocked]="blocked()" (pressed)="start()" />
                <p
                    class="flex items-center font-label text-label-sm text-on-surface-variant max-md:py-0.5 max-md:text-label-md"
                >
                    <span class="h-px flex-1 bg-outline-variant" aria-hidden="true"></span>
                    <span class="px-3">{{ texts.divider }}</span>
                    <span class="h-px flex-1 bg-outline-variant" aria-hidden="true"></span>
                </p>
            </div>
        }
    `,
})
export class GoogleAccessComponent {
    private readonly google = inject(GoogleSignIn);
    private destroyed = false;

    readonly mode = input.required<GoogleFlow["modo"]>();
    readonly remember = input(false);
    readonly returnTo = input<string | null>(null);
    readonly blocked = input(false);
    readonly leaving = model(false);

    protected readonly available = inject(GoogleProviders).available;
    protected readonly label = computed(() =>
        this.mode() === "register" ? GOOGLE_BUTTON_TEXTS.register : GOOGLE_BUTTON_TEXTS.label,
    );
    protected readonly failed = signal(false);
    protected readonly texts = GOOGLE_ACCESS_TEXTS;
    protected readonly leave = leaveItem;

    constructor() {
        inject(DestroyRef).onDestroy(() => {
            this.destroyed = true;
        });
    }

    protected async start(): Promise<void> {
        this.failed.set(false);
        this.leaving.set(true);
        const flow = { remember: this.remember(), retorno: this.returnTo(), modo: this.mode() };
        const reached = await this.google.start(flow, () => !this.destroyed);
        if (this.destroyed) {
            return;
        }
        if (!reached) {
            this.failed.set(true);
        }
        // Sin Google el bloque desaparece y no debe dejar bloqueado el botón principal.
        if (!reached || !this.available()) {
            this.leaving.set(false);
        }
    }

    protected onPageShow(event: PageTransitionEvent): void {
        if (event.persisted) {
            this.leaving.set(false);
        }
    }
}
