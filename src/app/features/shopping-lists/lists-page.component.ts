import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    buttonClasses,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    PaginationComponent,
    SkeletonComponent,
    type ChipOption,
} from "@app/shared";
import { ListCardComponent } from "./list-card.component";
import { NewListDialogService } from "./new-list-dialog.component";
import type { ShoppingListStatus } from "./shopping-model";
import { contextFor } from "./shopping-context";
import { ShoppingFrameComponent } from "./shopping-frame.component";
import { clampPage, needsNormalizing, parseListParams, serializeListParams, type ListParams } from "./shopping-params";
import { ListsState } from "./shopping-state.service";
import { SHOPPING_TEXTS } from "./shopping-texts";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-lists-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        ListCardComponent,
        PaginationComponent,
        ShoppingFrameComponent,
        SkeletonComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-shopping-frame
            [title]="texts.title"
            [subtitle]="subtitle()"
            [help]="texts.help"
            gate="household"
            [rosterGroupId]="active.activeId()"
            [busy]="state.busy()"
            [updatedAt]="state.receivedAt()"
            [showNewList]="true"
            (refresh)="state.reload()"
            (newList)="create()"
        >
            <ng-template>
                <section
                    class="flex flex-col gap-gutter-md"
                    aria-labelledby="lists-heading"
                    [attr.aria-busy]="state.lists.loading() ? 'true' : null"
                >
                    <h2 id="lists-heading" class="sr-only">{{ texts.index.listRegion }}</h2>
                    <zx-chip-group
                        [label]="texts.index.statusLabel"
                        [options]="statusOptions"
                        [value]="params().status ?? 'todas'"
                        (valueChange)="changeStatus($event)"
                    />
                    @if (state.lists.state().status === "error") {
                        <zx-error-state [compact]="true" [error]="state.lists.state().error" (retry)="state.reload()" />
                    } @else if (state.lists.state().data; as page) {
                        @if (page.data.length === 0) {
                            @if (params().status !== null) {
                                <zx-empty-state
                                    icon="filter_alt_off"
                                    [title]="texts.index.emptyFilteredTitle"
                                    [message]="texts.index.emptyFilteredMessage"
                                >
                                    <button type="button" [class]="secondaryClasses" (click)="changeStatus('todas')">
                                        {{ texts.index.clearFilter }}
                                    </button>
                                </zx-empty-state>
                            } @else {
                                <zx-empty-state
                                    icon="shopping_cart"
                                    [title]="texts.index.emptyTitle"
                                    [message]="texts.index.emptyMessage"
                                >
                                    @if (ctx().canWrite) {
                                        <button
                                            type="button"
                                            [class]="primaryClasses"
                                            data-testid="create-first"
                                            (click)="create()"
                                        >
                                            {{ texts.index.createFirst }}
                                        </button>
                                    }
                                </zx-empty-state>
                            }
                        } @else {
                            <ul
                                class="zx-content-in m-0 grid list-none grid-cols-1 gap-gutter-md p-0 lg:grid-cols-2"
                                [attr.aria-label]="texts.index.listRegion"
                            >
                                @for (list of page.data; track list.id; let index = $index) {
                                    <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                        <zx-list-card [list]="list" />
                                    </li>
                                }
                            </ul>
                            @if (page.totalPages > 1) {
                                <zx-pagination
                                    [page]="page.page"
                                    [totalPages]="page.totalPages"
                                    [busy]="state.lists.loading()"
                                    [label]="texts.index.paginationLabel"
                                    (pageChange)="goToPage($event)"
                                />
                            }
                        }
                    } @else {
                        <zx-skeleton kind="card" [rows]="3" />
                    }
                </section>
            </ng-template>
        </zx-shopping-frame>
    `,
})
export class ListsPageComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly dialog = inject(NewListDialogService);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    protected readonly state = inject(ListsState);
    protected readonly active = inject(ActiveGroup);
    protected readonly texts = SHOPPING_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly statusOptions: readonly ChipOption[] = (
        Object.keys(SHOPPING_TEXTS.index.statusOptions) as (keyof typeof SHOPPING_TEXTS.index.statusOptions)[]
    ).map((value) => ({ value, label: SHOPPING_TEXTS.index.statusOptions[value] }));
    protected readonly params = computed(() => parseListParams(this.query()));
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    protected readonly subtitle = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? undefined : SHOPPING_TEXTS.household(name);
    });

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            const params = this.params();
            if (this.active.status() !== "ready" || id === null) {
                return;
            }
            untracked(() => {
                this.state.load({ status: params.status, page: params.page });
            });
        });
        effect(() => {
            const params = this.params();
            const source = this.query();
            const serialized = serializeListParams(params);
            if (needsNormalizing(source, serialized)) {
                untracked(() => {
                    void this.navigate(params, true);
                });
            }
        });
        effect(() => {
            const block = this.state.lists.state();
            const params = this.params();
            if (block.status !== "ready" || block.data === null) {
                return;
            }
            const target = clampPage(params.page, block.data.totalPages);
            if (target !== params.page) {
                untracked(() => {
                    void this.navigate({ ...params, page: target }, true);
                });
            }
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected changeStatus(value: string): void {
        const status = value === "todas" ? null : (value as ShoppingListStatus);
        void this.navigate({ status, page: 1 });
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
    }

    // El hogar se fija al abrir el diálogo: si cambia a mitad de vuelo, la lista nueva no toca el otro hogar.
    protected create(): void {
        const groupId = this.active.activeId();
        if (groupId !== null) {
            void this.dialog.open(groupId).then((result) => {
                if (result === "review") {
                    this.state.reload();
                }
            });
        }
    }

    private navigate(params: ListParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeListParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
