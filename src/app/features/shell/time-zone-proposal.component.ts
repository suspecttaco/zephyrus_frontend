import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    type AnimationCallbackEvent,
} from "@angular/core";
import { cityOf, offsetLabel, PreferenceCatalogs, TimeZoneProposal } from "@app/core/preferences";
import { ButtonComponent, leavePane, NOW, paneClass, zoneOffsetMinutes } from "@app/shared";
import { SHELL_TEXTS, zoneProposalText } from "./shell-texts";

@Component({
    selector: "zx-time-zone-proposal",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent],
    host: { class: "grid empty:hidden" },
    template: `
        @if (zone(); as current) {
            <div [class]="paneClass" (animate.leave)="leave($event)">
                <section class="min-h-0 pb-gutter-md" role="region" [attr.aria-label]="texts.zoneProposalLabel">
                    <div
                        class="mx-auto flex w-full max-w-6xl flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md sm:flex-row sm:items-center sm:px-gutter-lg"
                        role="status"
                    >
                        <div class="flex min-w-0 flex-1 items-center gap-gutter-md">
                            <span
                                class="material-symbols-outlined grid size-11 shrink-0 place-items-center rounded-full bg-surface-container text-title-lg text-primary"
                                aria-hidden="true"
                                >public</span
                            >
                            <p class="flex min-w-0 flex-col gap-gutter-xs text-body-md text-pretty text-on-surface">
                                <span data-testid="zone-proposal-text">{{ message() }}</span>
                                @if (proposal.failed()) {
                                    <span class="text-error" role="alert" data-testid="zone-proposal-error">{{
                                        texts.zoneProposalError
                                    }}</span>
                                }
                            </p>
                        </div>
                        <div class="flex shrink-0 flex-wrap items-center justify-end gap-gutter-sm">
                            <button
                                zxButton
                                type="button"
                                [bare]="true"
                                class="min-h-11 rounded-full px-gutter-md font-label text-label-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                                [blocked]="proposal.saving()"
                                (click)="proposal.dismiss()"
                            >
                                {{ texts.zoneProposalLater }}
                            </button>
                            <button
                                zxButton
                                type="button"
                                [bare]="true"
                                class="min-h-11 rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary hover:opacity-95"
                                [loading]="proposal.saving()"
                                [loadingLabel]="texts.zoneProposalSaving"
                                (click)="accept()"
                            >
                                {{ texts.zoneProposalAccept }}
                            </button>
                        </div>
                    </div>
                </section>
            </div>
        }
    `,
})
export class TimeZoneProposalComponent {
    protected readonly proposal = inject(TimeZoneProposal);
    private readonly catalogs = inject(PreferenceCatalogs);
    private readonly now = inject(NOW);

    protected readonly texts = SHELL_TEXTS;
    protected readonly paneClass = paneClass("forward");
    protected readonly zone = computed(() => this.proposal.proposal());
    // Durante la animación de salida la propuesta ya es nula: el texto conserva la última zona para no vaciarse a media transición.
    private lastZone: string | null = null;
    protected readonly message = computed(() => {
        const zone = this.zone() ?? this.lastZone;
        this.lastZone = zone;
        return zone === null ? "" : zoneProposalText(cityOf(zone), offsetLabel(zoneOffsetMinutes(this.now(), zone)));
    });

    constructor() {
        effect(() => {
            if (this.proposal.candidate() !== null) {
                this.catalogs.ensure(["timeZones"]);
            }
        });
    }

    protected accept(): void {
        void this.proposal.accept();
    }

    protected leave(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }
}
