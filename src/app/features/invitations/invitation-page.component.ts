import { ChangeDetectionStrategy, Component, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { codeFromFragment } from "@app/core/invitations/invitation-link";
import { PendingCode } from "@app/core/invitations/pending-code";
import { LinkPageComponent } from "@app/shared/link-page/link-page.component";
import { InvitationFlowComponent } from "./invitation-flow.component";

@Component({
    selector: "zx-invitation-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [InvitationFlowComponent, LinkPageComponent],
    host: { class: "block" },
    template: `
        <zx-link-page>
            @for (key of arrivals(); track "arrival-" + key) {
                <zx-invitation-flow (joined)="onJoined($event)" (dismissed)="leave()" (toGroups)="leave()" />
            }
        </zx-link-page>
    `,
})
export class InvitationPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly pending = inject(PendingCode);
    private arrival = 0;
    private cleaning = false;

    // Una entrada por código recibido: llegar con otro enlace sin salir de la página reinicia el flujo.
    protected readonly arrivals = signal<number[]>([]);

    constructor() {
        this.route.fragment.pipe(takeUntilDestroyed()).subscribe((fragment) => {
            void this.receive(fragment);
        });
    }

    protected onJoined(groupId: string): void {
        void this.router.navigate(["/grupo", groupId], { replaceUrl: true });
    }

    protected leave(): void {
        void this.router.navigate(["/grupo"], { replaceUrl: true });
    }

    // El código sale de la barra de direcciones antes de cualquier petición propia.
    private async receive(fragment: string | null): Promise<void> {
        const code = codeFromFragment(fragment);
        // La propia limpieza de la URL vuelve a avisar, ya sin fragmento.
        if (code === null && (this.cleaning || this.arrivals().length > 0)) {
            return;
        }
        if (code !== null) {
            this.pending.save(code);
        }
        const dirty = fragment !== null || this.route.snapshot.queryParamMap.has("codigo");
        if (dirty) {
            this.cleaning = true;
            await this.router.navigate([], { relativeTo: this.route, replaceUrl: true });
            this.cleaning = false;
        }
        this.arrivals.set([++this.arrival]);
    }
}
