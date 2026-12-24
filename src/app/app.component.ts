import {
    Component,
    ElementRef,
    InjectionToken,
    ViewContainerRef,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { RouterOutlet } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ConnectionMonitor } from "@app/core/connection";
import { ButtonComponent } from "@app/shared/button/button.component";
import { ConnectionBannerComponent } from "@app/shared/connection-banner/connection-banner.component";
import { SESSION_GATE_TEXTS } from "@app/shared/session-gate/session-gate-texts";
import { ToastHostComponent } from "@app/shared/toast/toast-host.component";

export const SESSION_GATE_LOADER = new InjectionToken("SESSION_GATE_LOADER", {
    factory: () => () => import("@app/shared/session-gate/session-gate.component"),
});

@Component({
    selector: "zx-root",
    imports: [ButtonComponent, ConnectionBannerComponent, RouterOutlet, ToastHostComponent],
    template: `
        @if (!restoring()) {
            <zx-connection-banner />
        } @else if (!gateLoaded()) {
            <div
                class="bg-background text-on-background fixed inset-0 flex flex-col items-center justify-center gap-gutter-md px-gutter-lg text-center"
                role="status"
            >
                @if (gateFailed()) {
                    <p>{{ texts.unreachable.title }}</p>
                    <p class="text-on-surface-variant">{{ texts.unreachable.body }}</p>
                    <button #retry zxButton type="button" (click)="reload()">{{ texts.retry }}</button>
                } @else {
                    {{ texts.opening.title }}
                    <div class="bg-surface-container h-1 w-40 overflow-hidden rounded-full" aria-hidden="true">
                        <div class="zx-indeterminate bg-primary h-full w-2/5 rounded-full"></div>
                    </div>
                }
            </div>
        }
        <ng-container #gate />
        <router-outlet />
        <zx-toast-host />
    `,
})
export class AppComponent {
    private readonly auth = inject(AuthService);
    private readonly slot = viewChild.required("gate", { read: ViewContainerRef });
    protected readonly restoring = computed(() => this.auth.restorePhase() !== "done");
    protected readonly gateLoaded = signal(false);
    protected readonly gateFailed = signal(false);
    protected readonly texts = SESSION_GATE_TEXTS;
    private readonly monitor = inject(ConnectionMonitor);
    private readonly retryButton = viewChild<string, ElementRef<HTMLButtonElement>>("retry", { read: ElementRef });

    constructor() {
        const load = inject(SESSION_GATE_LOADER);
        effect(() => {
            this.retryButton()?.nativeElement.focus();
        });
        effect(() => {
            const slot = this.slot();
            if (!this.restoring()) {
                slot.clear();
                return;
            }
            // Carga diferida a mano: @defer mete en el arranque unos 8 kB de su propio motor.
            void load().then(
                ({ SessionGateComponent }) => {
                    if (untracked(this.restoring) && slot.length === 0) {
                        slot.createComponent(SessionGateComponent);
                        this.gateLoaded.set(true);
                    }
                },
                () => {
                    this.gateFailed.set(true);
                },
            );
        });
    }

    // Un import() fallido no se puede repetir con garantías (y tras un despliegue el chunk ya no existe): se recarga.
    protected reload(): void {
        this.monitor.reloadView();
    }
}
