import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import { EmptyStateComponent } from "@app/shared";
import { BalancesState } from "./balances-state.service";
import { BALANCE_TEXTS } from "./balances-texts";
import { MyShareLinesComponent } from "./my-share-lines.component";
import { MyShareSummaryComponent } from "./my-share-summary.component";

@Component({
    selector: "zx-my-share-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [EmptyStateComponent, MyShareLinesComponent, MyShareSummaryComponent],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        @if (denied()) {
            <zx-empty-state icon="lock" [title]="texts.notMemberTitle" [message]="texts.notMemberMessage" />
        } @else {
            <zx-my-share-summary [state]="state.myShare.state()" (retry)="state.loadMyShare()" />
            <zx-my-share-lines />
        }
    `,
})
export class MySharePageComponent {
    private readonly active = inject(ActiveGroup);
    private readonly directory = inject(MemberDirectory);

    protected readonly state = inject(BalancesState);
    protected readonly texts = BALANCE_TEXTS;
    private readonly askable = computed(() => {
        const id = this.active.activeId();
        const roster = id === null ? undefined : this.directory.rosterOf(id);
        return roster?.status === "failed" || (roster?.status === "ready" && roster.role !== null);
    });
    protected readonly denied = computed(() => {
        const id = this.active.activeId();
        const roster = id === null ? undefined : this.directory.rosterOf(id);
        const outsider = roster?.status === "ready" && roster.role === null;
        return outsider || this.state.myShareForbidden();
    });

    constructor() {
        effect(() => {
            if (this.active.activeId() !== null && this.askable()) {
                untracked(() => {
                    this.state.loadMyShare();
                });
            }
        });
    }
}
