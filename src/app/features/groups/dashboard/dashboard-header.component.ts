import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { MemberDirectory, type Group, type Member } from "@app/core/groups";
import { initials, modalLink } from "@app/shared";
import { inject } from "@angular/core";
import { GroupChipComponent } from "../group-chip.component";
import { GROUP_TEXTS } from "../groups-texts";
import { DASHBOARD_PANEL_TEXTS } from "./dashboard-texts";
import { AVATAR_LIMIT } from "./household-dashboard-model";

const ACTION =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full px-gutter-md " +
    "font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const SECONDARY = `${ACTION} border border-outline-variant bg-surface text-on-surface hover:bg-surface-container`;
const PRIMARY = `${ACTION} bg-primary text-on-primary hover:opacity-95`;

const TONES = [
    "bg-primary text-on-primary",
    "bg-secondary-container text-on-secondary-container",
    "bg-surface-container text-on-surface",
    "bg-primary-container text-on-primary-container",
];
const AVATAR = "flex h-7 w-7 items-center justify-center rounded-full border-2 border-surface font-label text-label-sm";

@Component({
    selector: "zx-dashboard-header",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [GroupChipComponent, RouterLink],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="zx-item-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl"
            data-testid="dashboard-header"
        >
            <div class="flex flex-col gap-gutter-md lg:flex-row lg:items-center lg:justify-between">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <span class="font-label text-label-md uppercase tracking-wider text-on-surface-variant">{{
                        texts.kicker
                    }}</span>
                    <div class="flex flex-wrap items-center gap-gutter-sm">
                        <h1
                            class="min-w-0 font-headline text-headline-lg text-balance text-on-surface [overflow-wrap:anywhere]"
                        >
                            {{ group().name }}
                        </h1>
                        @if (isActive()) {
                            <zx-group-chip class="zx-content-in" tone="success" icon="check_circle">{{
                                activeLabel
                            }}</zx-group-chip>
                        }
                    </div>
                    @if (members(); as list) {
                        <div class="zx-content-in flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">
                            <div class="flex -space-x-2" role="group" [attr.aria-label]="texts.membersLabel">
                                @for (member of avatars(); track member.id) {
                                    <span
                                        role="img"
                                        [class]="member.classes"
                                        [title]="member.name"
                                        [attr.aria-label]="member.name"
                                        >{{ member.initials }}</span
                                    >
                                }
                                @if (hidden(); as rest) {
                                    <span
                                        role="img"
                                        [class]="moreClasses"
                                        [title]="rest.names"
                                        [attr.aria-label]="rest.names"
                                        >{{ texts.moreMembers(rest.count) }}</span
                                    >
                                }
                            </div>
                            <span
                                class="font-body text-body-md text-on-surface-variant tabular-nums"
                                data-testid="header-meta"
                                >{{ texts.headerMeta(list.length) }}</span
                            >
                        </div>
                    }
                </div>
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    <a
                        [class]="secondary"
                        [routerLink]="['/grupo', group().id, 'ajustes']"
                        data-testid="household-settings"
                    >
                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">group</span>
                        <span>{{ texts.membersAndSettings }}</span>
                    </a>
                    <a [class]="secondary" routerLink="/liquidaciones" data-testid="settle-balance">
                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">payments</span>
                        <span>{{ texts.settleBalance }}</span>
                    </a>
                    @if (canRegister()) {
                        <a
                            class="zx-content-in"
                            [class]="primary"
                            [routerLink]="expenseLink"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            data-testid="register-expense"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                            <span>{{ texts.registerExpense }}</span>
                        </a>
                    }
                </div>
            </div>
        </section>
    `,
})
export class DashboardHeaderComponent {
    private readonly directory = inject(MemberDirectory);

    readonly group = input.required<Group>();
    readonly members = input<readonly Member[] | null>(null);
    readonly isActive = input(false);
    readonly canRegister = input(false);

    protected readonly texts = DASHBOARD_PANEL_TEXTS;
    protected readonly activeLabel = GROUP_TEXTS.active;
    protected readonly secondary = SECONDARY;
    protected readonly primary = PRIMARY;
    protected readonly expenseLink = modalLink("gasto-grupo", "nuevo");
    protected readonly moreClasses = `${AVATAR} bg-surface-container-high text-on-surface`;
    protected readonly avatars = computed(() =>
        (this.members() ?? []).slice(0, AVATAR_LIMIT).map((member, index) => {
            const name = this.directory.nameOf(member.userId);
            return {
                id: member.userId,
                name,
                initials: initials(name),
                classes: `${AVATAR} ${TONES[index % TONES.length] ?? ""}`,
            };
        }),
    );
    protected readonly hidden = computed(() => {
        const rest = (this.members() ?? []).slice(AVATAR_LIMIT);
        return rest.length === 0
            ? null
            : { count: rest.length, names: rest.map((member) => this.directory.nameOf(member.userId)).join(", ") };
    });
}
