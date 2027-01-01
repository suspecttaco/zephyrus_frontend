import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import type { ReleaseNotePage } from "@app/core/release-notes/release-note-model";
import { ReleaseNotesApi } from "@app/core/release-notes/release-notes-api.service";
import {
    AlertComponent,
    Block,
    EmptyStateComponent,
    ErrorStateComponent,
    MovementsPagerComponent,
    SkeletonComponent,
    buttonClasses,
    leaveItem,
} from "@app/shared";
import { ReleaseNoteBodyComponent } from "@app/shared/release-note-body/release-note-body.component";
import { finalize } from "rxjs";
import { NEWS_TEXTS } from "./news-texts";

const MAX_STAGGER = 8;
const PAGE = /^[1-9]\d{0,3}$/;

@Component({
    selector: "zx-news-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        ReleaseNoteBodyComponent,
        SkeletonComponent,
    ],
    host: { class: "block md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-3xl flex-col gap-gutter-lg" [attr.aria-busy]="busy()">
            <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h1
                    #heading
                    tabindex="-1"
                    class="m-0 font-headline text-headline-lg text-on-surface focus:outline-none"
                >
                    {{ texts.title }}
                </h1>
                <button
                    type="button"
                    data-testid="refresh"
                    [class]="secondary"
                    [attr.aria-busy]="busy() ? 'true' : null"
                    (click)="reload()"
                >
                    <span
                        class="material-symbols-outlined text-[18px]"
                        [class.animate-spin]="busy()"
                        [class.motion-reduce:animate-none]="busy()"
                        aria-hidden="true"
                        >refresh</span
                    >
                    <span>{{ texts.refresh }}</span>
                </button>
            </div>

            @if (list.state().status === "error") {
                <zx-error-state [error]="list.state().error" (retry)="reload()" />
            } @else if (list.state().data; as page) {
                @if (reloadFailed()) {
                    <zx-alert class="zx-content-in" variant="warning" icon="sync_problem" data-testid="reload-failed">
                        <span class="flex flex-wrap items-center gap-gutter-sm">
                            {{ texts.reloadFailed }}
                            <button type="button" [class]="secondary" (click)="reload()">{{ texts.retry }}</button>
                        </span>
                    </zx-alert>
                }
                @if (page.data.length > 0) {
                    <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.listRegion">
                        @for (note of page.data; track note.date; let index = $index) {
                            <li
                                class="zx-item-in rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                                [style.--zx-index]="stagger(index)"
                                (animate.leave)="leave($event)"
                            >
                                <zx-release-note-body [date]="note.date" [text]="note.text" [level]="2" />
                            </li>
                        }
                    </ul>
                } @else if (busy()) {
                    <zx-skeleton kind="list" [rows]="3" [label]="texts.loading" />
                } @else {
                    <zx-empty-state icon="campaign" [title]="texts.emptyTitle" [message]="texts.emptyMessage" />
                }
                @if (page.totalPages > 1) {
                    <zx-movements-pager
                        [page]="page.page"
                        [totalPages]="page.totalPages"
                        [busy]="list.loading()"
                        [label]="texts.paginationLabel"
                        (pageChange)="goToPage($event)"
                    />
                }
            } @else {
                <zx-skeleton kind="card" [rows]="4" [label]="texts.loading" />
            }
        </div>
    `,
})
export class NewsPageComponent {
    private readonly api = inject(ReleaseNotesApi);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private focusOnArrival = false;

    protected readonly texts = NEWS_TEXTS;
    protected readonly secondary = buttonClasses("secondary");
    protected readonly leave = leaveItem;
    protected readonly list = new Block<ReleaseNotePage>();
    protected readonly reloadFailed = signal(false);
    private readonly reloading = signal(false);
    protected readonly busy = computed(() => this.list.loading() || this.reloading());
    private readonly pageNumber = computed(() => {
        const page = this.queryParams().get("pagina");
        return page !== null && PAGE.test(page) ? Number(page) : 1;
    });

    constructor() {
        effect(() => {
            const page = this.pageNumber();
            untracked(() => {
                this.reloadFailed.set(false);
                this.reloading.set(false);
                this.list.load(this.api.list(page));
            });
        });
        effect(() => {
            const current = this.list.state();
            const page = this.pageNumber();
            if (current.status !== "ready" || current.data === null) {
                return;
            }
            const target = Math.min(page, Math.max(current.data.totalPages, 1));
            untracked(() => {
                if (target !== page) {
                    void this.navigate(target, true);
                } else if (this.focusOnArrival) {
                    this.focusOnArrival = false;
                    queueMicrotask(() => {
                        this.heading()?.nativeElement.focus();
                    });
                }
            });
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected reload(): void {
        if (this.list.loading() || this.reloading()) {
            return;
        }
        const source = this.api.list(this.pageNumber());
        this.reloadFailed.set(false);
        if (this.list.state().data === null) {
            this.list.load(source);
            return;
        }
        this.reloading.set(true);
        this.list.refresh(
            source.pipe(
                finalize(() => {
                    this.reloading.set(false);
                }),
            ),
            () => {
                this.reloadFailed.set(true);
            },
        );
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        void this.navigate(page);
    }

    private navigate(page: number, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { pagina: page > 1 ? String(page) : null },
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
