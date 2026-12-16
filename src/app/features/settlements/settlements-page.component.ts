import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    PageHeaderComponent,
    SkeletonComponent,
} from "@app/shared";
import { PairBalancesComponent } from "./pair-balances.component";
import { SettlePlanComponent } from "./settle-plan.component";
import { contextFor, roleStateOf } from "./settlements-context";
import { SettlementsListComponent } from "./settlements-list.component";
import { SettlementsState } from "./settlements-state.service";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

@Component({
    selector: "zx-settlements-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PageHeaderComponent,
        PairBalancesComponent,
        RouterLink,
        SettlePlanComponent,
        SettlementsListComponent,
        SkeletonComponent,
    ],
    providers: [SettlementsState],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.title" [subtitle]="subtitle()">
            @if (ready()) {
                <button
                    zxPageActions
                    type="button"
                    data-testid="refresh"
                    [class]="secondaryClasses"
                    [attr.aria-busy]="state.busy() ? 'true' : null"
                    (click)="state.reloadAll()"
                >
                    <span
                        class="material-symbols-outlined text-title-md"
                        [class.animate-spin]="state.busy()"
                        [class.motion-reduce:animate-none]="state.busy()"
                        aria-hidden="true"
                        >refresh</span
                    >
                    {{ texts.refresh }}
                </button>
            }
        </zx-page-header>

        @if (active.status() === "error") {
            <zx-error-state (retry)="active.refresh()" />
        } @else if (active.status() === "idle" || active.status() === "loading") {
            <zx-skeleton kind="card" [rows]="3" />
        } @else if (active.activeId() === null) {
            <zx-empty-state icon="family_restroom" [title]="texts.noHouseTitle" [message]="texts.noHouseMessage">
                <a [class]="secondaryClasses" routerLink="/grupo">{{ texts.goToGroup }}</a>
            </zx-empty-state>
        } @else {
            <p class="text-body-md text-on-surface-variant [overflow-wrap:anywhere]" data-testid="help">
                {{ texts.help }}
            </p>
            <div class="grid empty:hidden">
                @if (readOnly()) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0">
                            <zx-alert variant="info" icon="visibility" data-testid="read-only-note">{{
                                texts.readOnlyNote
                            }}</zx-alert>
                        </div>
                    </div>
                }
            </div>
            <div class="grid gap-gutter-lg lg:grid-cols-2 lg:items-start">
                <div class="flex min-w-0 flex-col gap-gutter-lg">
                    <zx-pair-balances [state]="state.direct.state()" [ctx]="ctx()" (retry)="state.reload('direct')" />
                    <zx-settle-plan
                        [plan]="state.plan.state()"
                        [direct]="state.direct.state()"
                        [ctx]="ctx()"
                        (retry)="state.reload('plan')"
                    />
                </div>
                <zx-settlements-list class="min-w-0" [ctx]="ctx()" />
            </div>
        }
    `,
})
export class SettlementsPageComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);

    protected readonly state = inject(SettlementsState);
    protected readonly active = inject(ActiveGroup);
    protected readonly texts = SETTLEMENT_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly ready = computed(() => this.active.status() === "ready" && this.active.activeId() !== null);
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    protected readonly readOnly = computed(
        () =>
            this.ready() &&
            (this.auth.role() === "READER" ||
                (roleStateOf(this.directory, this.active.activeId()) === "ready" && !this.ctx().canWrite)),
    );
    protected readonly subtitle = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? undefined : this.texts.household(name);
    });

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            if (id !== null) {
                untracked(() => {
                    this.directory.requestRosters([id]);
                    this.state.loadBalances();
                });
            }
        });
    }
}
