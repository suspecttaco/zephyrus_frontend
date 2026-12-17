import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    PaginationComponent,
    SkeletonComponent,
} from "@app/shared";
import { contextFor, roleStateOf } from "./group-context";
import { InvestmentCardComponent } from "./investment-card.component";
import { InvestmentsListState } from "./investments-list-state.service";
import { LiFrameComponent } from "./li-frame.component";
import {
    clampPage,
    needsNormalizing,
    parseInvestmentListParams,
    serializeInvestmentListParams,
} from "./loans-investments-params";
import { LI_TEXTS } from "./loans-investments-texts";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-investments-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        EmptyStateComponent,
        ErrorStateComponent,
        InvestmentCardComponent,
        LiFrameComponent,
        PaginationComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-li-frame tab="investments" [busy]="state.busy()" (refresh)="state.reload()">
            <ng-template>
                <section
                    class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
                    aria-labelledby="investments-list-heading"
                    [attr.aria-busy]="state.list.state().status === 'loading'"
                >
                    <div class="flex flex-wrap items-baseline justify-between gap-gutter-sm">
                        <h2 id="investments-list-heading" class="font-headline text-title-lg text-on-surface">
                            {{ texts.listTitle }}
                        </h2>
                        @if (state.list.state().data; as page) {
                            <span class="font-label text-label-lg text-on-surface-variant" data-testid="total">{{
                                texts.total(page.total)
                            }}</span>
                        }
                    </div>
                    @if (state.list.state().status === "error") {
                        <zx-error-state [compact]="true" [error]="state.list.state().error" (retry)="state.reload()" />
                    } @else if (state.list.state().data; as page) {
                        @if (page.data.length === 0) {
                            <zx-empty-state
                                icon="trending_up"
                                [title]="texts.emptyList"
                                [message]="texts.emptyListMessage"
                            >
                                @if (ctx().manager) {
                                    <a
                                        [class]="primaryClasses"
                                        routerLink="/inversiones/nueva"
                                        data-testid="empty-register"
                                        >{{ registerLabel }}</a
                                    >
                                } @else if (roleReady()) {
                                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="only-admin">
                                        {{ texts.onlyAdmin }}
                                    </p>
                                }
                            </zx-empty-state>
                        } @else {
                            <ul
                                class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                                [attr.aria-label]="texts.listRegion"
                            >
                                @for (item of page.data; track item.id; let index = $index) {
                                    <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                        <zx-investment-card [investment]="item" />
                                    </li>
                                }
                            </ul>
                            @if (!ctx().manager && roleReady()) {
                                <p class="m-0 text-body-md text-on-surface-variant" data-testid="only-admin">
                                    {{ texts.onlyAdmin }}
                                </p>
                            }
                            @if (page.totalPages > 1) {
                                <zx-pagination
                                    class="mt-gutter-lg"
                                    [page]="page.page"
                                    [totalPages]="page.totalPages"
                                    [label]="texts.paginationLabel"
                                    (pageChange)="goToPage($event)"
                                />
                            }
                        }
                    } @else {
                        <zx-skeleton kind="list" [rows]="4" />
                    }
                </section>
            </ng-template>
        </zx-li-frame>
    `,
})
export class InvestmentsListPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    protected readonly state = inject(InvestmentsListState);
    protected readonly texts = LI_TEXTS.investments;
    protected readonly registerLabel = LI_TEXTS.frame.registerInvestment;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly params = computed(() => parseInvestmentListParams(this.query()));
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    protected readonly roleReady = computed(
        () => this.auth.role() === "HOUSEHOLD_ADMIN" || roleStateOf(this.directory, this.active.activeId()) === "ready",
    );

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            const { page } = this.params();
            if (id === null || this.active.status() !== "ready" || this.query().has("hogar")) {
                return;
            }
            untracked(() => {
                this.state.load(page);
            });
        });
        effect(() => {
            const raw = this.query();
            const params = this.params();
            if (needsNormalizing(raw, serializeInvestmentListParams(params))) {
                untracked(() => {
                    void this.navigate(params.page, true);
                });
            }
        });
        effect(() => {
            const page = this.state.list.state();
            const params = this.params();
            if (page.status !== "ready" || page.data === null) {
                return;
            }
            const target = clampPage(params.page, page.data.totalPages);
            if (target !== params.page) {
                untracked(() => {
                    void this.navigate(target, true);
                });
            }
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected goToPage(page: number): void {
        void this.navigate(page);
    }

    private navigate(page: number, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeInvestmentListParams({ page }),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
