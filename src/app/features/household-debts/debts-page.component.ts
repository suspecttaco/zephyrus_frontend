import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory, GroupPanelLink } from "@app/core/groups";
import {
    AlertComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    HeaderContext,
    modalLink,
    BackToGroupComponent,
} from "@app/shared";
import { contextFor, roleStateOf } from "./debts-context";
import { DebtsListComponent } from "./debts-list.component";
import { parseHogar } from "./debts-params";
import { DebtsSkeletonComponent } from "./debts-skeleton.component";
import { DebtsState } from "./debts-state.service";
import { DebtsSummaryComponent } from "./debts-summary.component";
import { DEBT_TEXTS } from "./debts-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const PILL =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const OUTLINE = `${PILL} border border-outline-variant bg-surface px-gutter-md text-on-surface hover:bg-surface-container`;
const PRIMARY = `${PILL} bg-primary px-gutter-lg text-on-primary hover:opacity-95`;

@Component({
    selector: "zx-debts-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BackToGroupComponent,
        DebtsListComponent,
        DebtsSkeletonComponent,
        DebtsSummaryComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        RouterLink,
        LimitNoticeComponent,
        CreateLinkComponent,
    ],
    providers: [DebtsState],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <zx-back-to-group />
            @if (active.status() === "idle" || active.status() === "loading" || consuming()) {
                <zx-debts-skeleton kind="opening" />
                <zx-debts-skeleton kind="summary" />
                <zx-debts-skeleton kind="rows" />
            } @else {
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:flex-row sm:items-center sm:justify-between sm:p-gutter-xl"
                    data-testid="debts-opening"
                >
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <span
                            class="font-label text-label-md uppercase tracking-wider text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="debts-kicker"
                            >{{ kicker() }}</span
                        >
                        <h1 class="font-headline text-headline-lg text-balance text-on-surface">{{ texts.title }}</h1>
                        <p class="font-body text-body-md text-pretty text-on-surface-variant" data-testid="help">
                            {{ texts.help }}
                        </p>
                    </div>
                    @if (ready()) {
                        <div class="flex shrink-0 flex-wrap items-center gap-gutter-sm">
                            <a [class]="outlineClasses" routerLink="/prestamos" data-testid="loans-link">
                                <span class="material-symbols-outlined text-[18px]" aria-hidden="true"
                                    >trending_up</span
                                >
                                <span>{{ texts.loans }}</span>
                            </a>
                            <button
                                type="button"
                                [class]="outlineClasses"
                                data-testid="refresh"
                                [attr.aria-busy]="state.busy() ? 'true' : null"
                                (click)="state.reloadAll()"
                            >
                                <span
                                    class="material-symbols-outlined text-[18px]"
                                    [class.animate-spin]="state.busy()"
                                    [class.motion-reduce:animate-none]="state.busy()"
                                    aria-hidden="true"
                                    >refresh</span
                                >
                                <span>{{ texts.refresh }}</span>
                            </button>
                            @if (ctx().canWrite) {
                                <zx-create-link
                                    [link]="debtLink"
                                    [linkClass]="primaryClasses"
                                    [blockedBy]="debtsLimit.blockedBy()"
                                    testId="register-debt"
                                >
                                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                                    <span>{{ texts.registerDebt }}</span>
                                </zx-create-link>
                            }
                        </div>
                    }
                </section>

                @if (active.status() === "error") {
                    <zx-error-state (retry)="active.refresh()" />
                } @else if (active.activeId() === null) {
                    <zx-empty-state
                        icon="family_restroom"
                        [title]="texts.noHouseTitle"
                        [message]="texts.noHouseMessage"
                    >
                        <a [class]="outlineClasses" routerLink="/grupo">{{ texts.goToGroup }}</a>
                    </zx-empty-state>
                } @else {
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
                    <zx-limit-notice [usage]="debtsLimit" />
                    <zx-debts-summary [state]="state.summary.state()" (retry)="state.reload('summary')" />
                    <zx-debts-list [ctx]="ctx()" />
                    <div class="grid empty:hidden">
                        @if (showParticipationNote()) {
                            <div class="zx-pane zx-pane-in-forward">
                                <div class="min-h-0">
                                    <p
                                        class="m-0 text-body-md text-on-surface-variant"
                                        data-testid="participation-note"
                                    >
                                        {{ texts.participationNote }}
                                    </p>
                                </div>
                            </div>
                        }
                    </div>
                }
            }
        </div>
    `,
})
export class DebtsPageComponent {
    protected readonly debtLink = modalLink("deuda-hogar", "nueva");
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly headerContext = inject(HeaderContext);
    private readonly panel = inject(GroupPanelLink);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private consumed = false;

    protected readonly state = inject(DebtsState);
    protected readonly active = inject(ActiveGroup);
    protected readonly texts = DEBT_TEXTS;
    protected readonly primaryClasses = PRIMARY;
    protected readonly outlineClasses = OUTLINE;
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
    protected readonly kicker = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? this.texts.kickerFallback : this.texts.kicker(name);
    });

    protected readonly debtsLimit = limitUsage({
        noticeId: "limit-notice-household-debts",
        resources: ["household_debts"],
        groupId: () => this.active.activeId(),
        enabled: () => this.ctx().canWrite,
    });

    constructor() {
        effect((onCleanup) => {
            onCleanup(
                this.headerContext.connect({
                    title: DEBT_TEXTS.shellTitle,
                    backLabel: DEBT_TEXTS.backToHome,
                    backLink: this.panel.url(),
                }),
            );
        });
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
