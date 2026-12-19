import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    type AnimationCallbackEvent,
} from "@angular/core";
import { cityOf, offsetLabel, PreferenceCatalogs, TimeZoneProposal } from "@app/core/preferences";
import { AlertComponent, ButtonComponent, leavePane, NOW, paneClass, zoneOffsetMinutes } from "@app/shared";
import { SHELL_TEXTS, zoneProposalText } from "./shell-texts";

@Component({
    selector: "zx-time-zone-proposal",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent],
    host: { class: "grid empty:hidden" },
    template: `
        @if (zone(); as current) {
            <div [class]="paneClass" (animate.leave)="leave($event)">
                <section class="min-h-0 pb-gutter-md" role="region" [attr.aria-label]="texts.zoneProposalLabel">
                    <zx-alert variant="info" icon="public">
                        <span class="flex flex-col gap-gutter-sm">
                            <span data-testid="zone-proposal-text">{{ message() }}</span>
                            @if (proposal.failed()) {
                                <span class="text-error" role="alert" data-testid="zone-proposal-error">{{
                                    texts.zoneProposalError
                                }}</span>
                            }
                            <span class="flex flex-wrap items-center gap-gutter-sm">
                                <button
                                    zxButton
                                    type="button"
                                    [loading]="proposal.saving()"
                                    [loadingLabel]="texts.zoneProposalSaving"
                                    (click)="accept()"
                                >
                                    {{ texts.zoneProposalAccept }}
                                </button>
                                <button
                                    zxButton
                                    type="button"
                                    variant="secondary"
                                    [blocked]="proposal.saving()"
                                    (click)="proposal.dismiss()"
                                >
                                    {{ texts.zoneProposalLater }}
                                </button>
                            </span>
                        </span>
                    </zx-alert>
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
