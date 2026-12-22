import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import type { Group, RosterEntry } from "@app/core/groups";
import { DatePipe } from "@app/shared";
import { GroupChipComponent } from "./group-chip.component";
import { createdLine, roleBadge } from "./groups-model";
import { GROUP_TEXTS } from "./groups-texts";

@Component({
    selector: "zx-group-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, GroupChipComponent, RouterLink],
    host: { class: "block h-full min-w-0" },
    template: `
        <article
            class="flex h-full flex-col justify-between gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:p-gutter-lg"
            [attr.aria-labelledby]="titleId()"
        >
            <div class="flex flex-col gap-gutter-sm max-md:contents">
                <div class="flex flex-wrap items-center gap-gutter-xs">
                    @if (isActive()) {
                        <zx-group-chip tone="success" icon="check_circle">{{ texts.active }}</zx-group-chip>
                    }
                    @if (ready(); as entry) {
                        @if (entry.role; as role) {
                            <zx-group-chip [tone]="badge(role).tone" [icon]="badge(role).icon">{{
                                badge(role).label
                            }}</zx-group-chip>
                        }
                    } @else if (loading()) {
                        <span
                            class="zx-skeleton-block inline-block w-24 rounded-full bg-surface-container-high"
                            style="height: 22px"
                            role="status"
                            [attr.aria-label]="texts.loadingRole"
                            data-testid="roster-loading"
                        ></span>
                    }
                </div>
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h2 [id]="titleId()" class="font-headline text-title-lg text-on-surface [overflow-wrap:anywhere]">
                        {{ group().name }}
                    </h2>
                    <p class="font-body text-body-md text-on-surface-variant tabular-nums">
                        {{ line(group().createdAt | zxDate: "medium") }}
                    </p>
                </div>
            </div>
            <div class="flex items-center justify-between border-t border-outline-variant pt-gutter-md">
                <a
                    class="inline-flex min-h-11 items-center gap-gutter-xs rounded font-label text-label-lg text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-10"
                    data-testid="group-detail-link"
                    [routerLink]="['/grupo', group().id]"
                    (click)="activate.emit(group())"
                >
                    <span
                        >{{ texts.viewDetail }}<span class="sr-only"> de {{ group().name }}</span></span
                    >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
                </a>
            </div>
        </article>
    `,
})
export class GroupCardComponent {
    readonly group = input.required<Group>();
    readonly isActive = input(false);
    readonly roster = input<RosterEntry | undefined>();
    readonly activate = output<Group>();

    protected readonly texts = GROUP_TEXTS;
    protected readonly titleId = computed(() => `zx-group-${this.group().id}`);
    protected readonly loading = computed(() => {
        const entry = this.roster();
        return entry === undefined || entry.status === "loading";
    });
    protected readonly ready = computed(() => {
        const entry = this.roster();
        return entry?.status === "ready" ? entry : null;
    });

    protected badge = roleBadge;

    protected line(date: string): string {
        return createdLine(date, this.ready()?.count ?? null);
    }
}
