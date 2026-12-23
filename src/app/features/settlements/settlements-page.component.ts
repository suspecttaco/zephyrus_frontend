import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import { AlertComponent, buttonClasses, EmptyStateComponent, ErrorStateComponent, HeaderContext } from "@app/shared";
import { BackToGroupComponent } from "../groups/back-to-group.component";
import { GroupPanelLink } from "../groups/group-panel-link.service";
import { PairBalancesComponent } from "./pair-balances.component";
import { SettlePlanComponent } from "./settle-plan.component";
import { contextFor, roleStateOf } from "./settlements-context";
import { SettlementsListComponent } from "./settlements-list.component";
import { SettlementsSkeletonComponent } from "./settlements-skeleton.component";
import { SettlementsState } from "./settlements-state.service";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

@Component({
    selector: "zx-settlements-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BackToGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PairBalancesComponent,
        RouterLink,
        SettlePlanComponent,
        SettlementsListComponent,
        SettlementsSkeletonComponent,
    ],
    providers: [SettlementsState],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <zx-back-to-group />
            @if (active.status() === "idle" || active.status() === "loading") {
                <zx-settlements-skeleton kind="opening" />
                <zx-settlements-skeleton kind="page" />
            } @else {
                <section
                    class="flex flex-col gap-gutter-xs rounded-lg border border-outline-variant bg-surface p-gutter-md md:flex-row md:items-center md:justify-between md:gap-gutter-md md:p-gutter-xl"
                    data-testid="settlements-opening"
                >
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <span
                            class="font-label text-label-md uppercase tracking-wider text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="settlements-kicker"
                            >{{ kicker() }}</span
                        >
                        <h1 class="font-headline text-headline-lg text-balance text-on-surface max-md:sr-only">
                            {{ texts.title }}
                        </h1>
                        <h2
                            class="font-headline text-display-lg-mobile text-balance text-on-surface md:hidden"
                            aria-hidden="true"
                        >
                            {{ texts.title }}
                        </h2>
                        <p class="font-body text-body-md text-pretty text-on-surface-variant" data-testid="help">
                            {{ texts.help }}
                        </p>
                    </div>
                    @if (ready()) {
                        <button
                            type="button"
                            class="inline-flex min-h-11 shrink-0 items-center justify-center gap-gutter-xs self-start whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-lg text-on-surface transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary max-md:hidden md:self-center"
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
                        <a [class]="secondaryClasses" routerLink="/grupo">{{ texts.goToGroup }}</a>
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
                    <div class="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-2">
                        <div class="flex min-w-0 flex-col gap-gutter-lg">
                            <zx-pair-balances
                                [state]="state.direct.state()"
                                [ctx]="ctx()"
                                (retry)="state.reload('direct')"
                            />
                            <zx-settle-plan
                                [plan]="state.plan.state()"
                                [direct]="state.direct.state()"
                                [ctx]="ctx()"
                                (retry)="state.reload('plan')"
                            />
                        </div>
                        <zx-settlements-list [ctx]="ctx()" />
                    </div>
                }
            }
        </div>
    `,
})
export class SettlementsPageComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly headerContext = inject(HeaderContext);
    private readonly panel = inject(GroupPanelLink);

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
    protected readonly kicker = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? this.texts.kickerFallback : this.texts.kicker(name);
    });

    constructor() {
        effect((onCleanup) => {
            const ready = this.ready();
            onCleanup(
                this.headerContext.connect({
                    title: SETTLEMENT_TEXTS.shellTitle,
                    backLabel: SETTLEMENT_TEXTS.backToHome,
                    backLink: this.panel.url(),
                    ...(ready
                        ? {
                              action: {
                                  label: SETTLEMENT_TEXTS.refresh,
                                  icon: "refresh",
                                  run: () => {
                                      this.state.reloadAll();
                                  },
                              },
                          }
                        : {}),
                }),
            );
        });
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
