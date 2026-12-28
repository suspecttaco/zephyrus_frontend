import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, model, signal } from "@angular/core";
import { GoogleProviders } from "@app/core/auth/google-providers";
import { GoogleSignIn, type GoogleFlow } from "@app/core/auth/google-sign-in";
import { AlertComponent, leaveItem } from "@app/shared";
import { GoogleButtonComponent } from "@app/shared/google-button/google-button.component";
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
            <div class="zx-content-in flex flex-col gap-gutter-md" (animate.leave)="leave($event)">
                <p class="flex items-center gap-gutter-sm font-label text-label-md text-on-surface-variant">
                    <span class="h-px flex-1 bg-outline-variant" aria-hidden="true"></span>
                    {{ texts.divider }}
                    <span class="h-px flex-1 bg-outline-variant" aria-hidden="true"></span>
                </p>
                @if (failed()) {
                    <zx-alert class="zx-content-in">{{ texts.unreachable }}</zx-alert>
                }
                <zx-google-button [loading]="leaving()" [blocked]="blocked()" (pressed)="start()" />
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
