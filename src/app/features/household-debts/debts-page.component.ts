import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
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
import { contextFor, roleStateOf } from "./debts-context";
import { DebtsListComponent } from "./debts-list.component";
import { parseHogar } from "./debts-params";
import { DebtsState } from "./debts-state.service";
import { DebtsSummaryComponent } from "./debts-summary.component";
import { DEBT_TEXTS } from "./debts-texts";

@Component({
    selector: "zx-debts-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        DebtsListComponent,
        DebtsSummaryComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PageHeaderComponent,
        RouterLink,
        SkeletonComponent,
    ],
    providers: [DebtsState],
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
            @if (ready() && ctx().canWrite) {
                <a zxPageActions [class]="primaryClasses" routerLink="/deudas/nueva" data-testid="register-debt">{{
                    texts.registerDebt
                }}</a>
            }
        </zx-page-header>

        @if (active.status() === "error") {
            <zx-error-state (retry)="active.refresh()" />
        } @else if (active.status() === "idle" || active.status() === "loading" || consuming()) {
            <zx-skeleton kind="card" [rows]="3" />
        } @else if (active.activeId() === null) {
            <zx-empty-state icon="family_restroom" [title]="texts.noHouseTitle" [message]="texts.noHouseMessage">
                <a [class]="secondaryClasses" routerLink="/grupo">{{ texts.goToGroup }}</a>
            </zx-empty-state>
        } @else {
            <p class="m-0 text-body-md text-on-surface-variant [overflow-wrap:anywhere]" data-testid="help">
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
            <zx-debts-summary [state]="state.summary.state()" (retry)="state.reload('summary')" />
            <zx-debts-list [ctx]="ctx()" />
            <div class="grid empty:hidden">
                @if (showParticipationNote()) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0">
                            <p class="m-0 text-body-md text-on-surface-variant" data-testid="participation-note">
                                {{ texts.participationNote }}
                            </p>
                        </div>
                    </div>
                }
            </div>
        }
    `,
})
export class DebtsPageComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private consumed = false;

    protected readonly state = inject(DebtsState);
    protected readonly active = inject(ActiveGroup);
    protected readonly texts = DEBT_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly consuming = computed(() => this.query().has("hogar"));
    protected readonly ready = computed(
        () => this.active.status() === "ready" && this.active.activeId() !== null && !this.consuming(),
    );
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    private readonly roleReady = computed(() => roleStateOf(this.directory, this.active.activeId()) === "ready");
    protected readonly readOnly = computed(
        () => this.ready() && (this.auth.role() === "READER" || (this.roleReady() && !this.ctx().canWrite)),
    );
    protected readonly showParticipationNote = computed(() => this.ready() && this.roleReady() && !this.ctx().manager);
    protected readonly subtitle = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? undefined : this.texts.household(name);
    });

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            if (this.ready() && id !== null) {
                untracked(() => {
                    this.directory.requestRosters([id]);
                    this.state.loadSummary();
                });
            }
        });
        effect(() => {
            const status = this.active.status();
            const present = this.consuming();
            if (status !== "ready" || !present || this.consumed) {
                return;
            }
            untracked(() => {
                this.consumed = true;
                const target = parseHogar(this.query());
                if (target !== null) {
                    this.active.select(target);
                }
                void this.router.navigate([], {
                    relativeTo: this.route,
                    queryParams: { hogar: null },
                    queryParamsHandling: "merge",
                    replaceUrl: true,
                });
            });
        });
    }
}
