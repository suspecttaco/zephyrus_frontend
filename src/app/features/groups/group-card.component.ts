import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import type { Group } from "@app/core/groups";
import type { RosterEntry } from "@app/core/groups";
import { BadgeComponent, CardDirective, DatePipe } from "@app/shared";
import { memberCountLabel, roleBadge } from "./groups-model";
import { GROUP_TEXTS } from "./groups-texts";

const LINK =
    "inline-flex min-h-11 items-center rounded font-label text-label-md text-primary hover:underline " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-group-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, CardDirective, DatePipe, RouterLink],
    host: { class: "block" },
    template: `
        <article zxCard class="flex h-full flex-col justify-between gap-gutter-md" [attr.aria-labelledby]="titleId()">
            <div class="flex flex-col gap-gutter-sm">
                <div class="flex min-h-7 flex-wrap items-center gap-gutter-sm">
                    @if (isActive()) {
                        <zx-badge tone="success" icon="check_circle">{{ texts.active }}</zx-badge>
                    }
                    @if (ready(); as entry) {
                        @if (entry.role; as role) {
                            <zx-badge [tone]="badge(role).tone" [icon]="badge(role).icon">{{
                                badge(role).label
                            }}</zx-badge>
                        }
                    } @else if (loading()) {
                        <span
                            class="zx-skeleton-block inline-block h-6 w-24 rounded-full bg-surface-container-high"
                            role="status"
                            [attr.aria-label]="texts.loadingRole"
                            data-testid="roster-loading"
                        ></span>
                    }
                </div>
                <h2 [id]="titleId()" class="font-headline text-title-lg text-on-surface break-words">
                    {{ group().name }}
                </h2>
                @if (group().description; as description) {
                    <p class="line-clamp-1 text-body-md text-on-surface-variant" [title]="description">
                        {{ description }}
                    </p>
                }
                <p class="font-label text-label-md text-on-surface-variant">
                    {{ texts.createdOn(group().createdAt | zxDate: "medium") }}
                    @if (ready(); as entry) {
                        · {{ count(entry.count) }}
                    }
                </p>
                @if (systemAdmin()) {
                    <p class="font-label text-label-md text-primary" data-testid="system-admin-legend">
                        {{ texts.systemAdminLegend }}
                    </p>
                }
            </div>
            <footer
                class="flex flex-wrap items-center justify-between gap-x-gutter-md border-t border-outline-variant pt-gutter-sm"
            >
                <a [class]="linkClasses" [routerLink]="['/grupo', group().id]"
                    >{{ texts.viewDetail }}<span class="sr-only"> de {{ group().name }}</span></a
                >
                @if (!isActive()) {
                    <button type="button" [class]="linkClasses" (click)="activate.emit(group())">
                        {{ texts.makeActive }}<span class="sr-only"> {{ group().name }}</span>
                    </button>
                }
            </footer>
        </article>
    `,
})
export class GroupCardComponent {
    readonly group = input.required<Group>();
    readonly isActive = input(false);
    readonly roster = input<RosterEntry | undefined>();
    readonly isSystemAdmin = input(false);
    readonly activate = output<Group>();

    protected readonly texts = GROUP_TEXTS;
    protected readonly linkClasses = LINK;
    protected readonly titleId = computed(() => `zx-group-${this.group().id}`);
    protected readonly loading = computed(() => {
        const entry = this.roster();
        return entry === undefined || entry.status === "loading";
    });
    protected readonly ready = computed(() => {
        const entry = this.roster();
        return entry?.status === "ready" ? entry : null;
    });
    protected readonly systemAdmin = computed(() => {
        const entry = this.ready();
        return this.isSystemAdmin() && entry !== null && entry.role === null;
    });

    protected badge = roleBadge;
    protected count = memberCountLabel;
}
