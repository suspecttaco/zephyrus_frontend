import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { MemberDirectory } from "@app/core/groups";
import { AvatarComponent, NOW, TIME_ZONE } from "@app/shared";
import type { DomainEvent } from "./activity-api.service";
import { describeEvent, eventTarget, stampOfEvent } from "./activity-model";
import { ACTIVITY_TEXTS } from "./activity-texts";

@Component({
    selector: "zx-activity-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, RouterLink],
    host: { class: "block" },
    template: `
        <div
            class="relative -mx-gutter-sm flex items-center gap-gutter-md rounded px-gutter-sm py-gutter-sm transition-colors duration-state-change focus-within:ring-2 focus-within:ring-primary"
            [class.hover:bg-surface-container-low]="target() !== null"
            data-testid="activity-event"
        >
            <zx-avatar
                size="row"
                [name]="actorName()"
                [tone]="knownName() === null ? 'muted' : 'primary'"
                [class.border]="knownName() === null"
                [class.border-outline-variant]="knownName() === null"
            />
            <div class="flex min-w-0 flex-1 flex-col">
                @if (target(); as link) {
                    <a
                        class="font-body text-body-md font-medium text-on-surface after:absolute after:inset-0 after:content-[''] focus-visible:outline-none [overflow-wrap:anywhere]"
                        [routerLink]="link.path"
                        [attr.aria-label]="texts.detail(phrase())"
                        data-testid="activity-link"
                        >{{ phrase() }}</a
                    >
                } @else {
                    <p class="m-0 font-body text-body-md font-medium text-on-surface [overflow-wrap:anywhere]">
                        {{ phrase() }}
                    </p>
                }
                <p
                    class="m-0 font-label text-label-sm tabular-nums text-on-surface-variant"
                    data-testid="activity-stamp"
                >
                    {{ stamp() }}
                </p>
            </div>
        </div>
    `,
})
export class ActivityRowComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly event = input.required<DomainEvent>();

    protected readonly texts = ACTIVITY_TEXTS;
    protected readonly knownName = computed(() => this.directory.knownName(this.event().actorId));
    protected readonly actorName = computed(() => this.directory.nameOf(this.event().actorId));
    protected readonly phrase = computed(() => describeEvent(this.event(), (id) => this.directory.nameOf(id)));
    protected readonly target = computed(() => eventTarget(this.event()));
    protected readonly stamp = computed(() => stampOfEvent(this.event().occurredAt, this.now(), this.timeZone));
}
