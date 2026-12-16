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
            class="relative flex items-start gap-gutter-md rounded px-gutter-sm py-gutter-md transition-colors duration-state-change focus-within:ring-2 focus-within:ring-primary hover:bg-surface-container-low"
            data-testid="activity-event"
        >
            <zx-avatar size="sm" [name]="knownName()" [tone]="knownName() === null ? 'neutral' : 'primary'" />
            <div class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                @if (target(); as link) {
                    <a
                        class="font-title text-title-md text-on-surface after:absolute after:inset-0 after:content-[''] focus-visible:outline-none [overflow-wrap:anywhere]"
                        [routerLink]="link.path"
                        [attr.aria-label]="texts.detail(phrase())"
                        data-testid="activity-link"
                        >{{ phrase() }}</a
                    >
                } @else {
                    <p class="m-0 font-title text-title-md text-on-surface [overflow-wrap:anywhere]">{{ phrase() }}</p>
                }
                <p class="m-0 font-label text-label-md text-on-surface-variant" data-testid="activity-stamp">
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
    protected readonly phrase = computed(() => describeEvent(this.event(), (id) => this.directory.nameOf(id)));
    protected readonly target = computed(() => eventTarget(this.event()));
    protected readonly stamp = computed(() => stampOfEvent(this.event().occurredAt, this.now(), this.timeZone));
}
