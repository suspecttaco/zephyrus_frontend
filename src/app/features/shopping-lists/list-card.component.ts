import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import { DatePipe, formatMoney, ProgressBarComponent, ValueFlashDirective } from "@app/shared";
import { ListStatusBadgeComponent } from "./list-status-badge.component";
import { barValue, type ShoppingList } from "./shopping-model";
import { SHOPPING_TEXTS } from "./shopping-texts";

@Component({
    selector: "zx-list-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, ListStatusBadgeComponent, ProgressBarComponent, RouterLink, ValueFlashDirective],
    host: { class: "block min-w-0" },
    template: `
        <a
            class="flex min-w-0 flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg transition duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            [routerLink]="['/listas', list().id]"
            [attr.aria-label]="texts.open(list().name)"
            data-testid="list-card"
        >
            <span class="flex items-start justify-between gap-gutter-sm">
                <span
                    class="min-w-0 font-headline text-title-lg text-on-surface [overflow-wrap:anywhere]"
                    data-testid="name"
                    >{{ list().name }}</span
                >
                <zx-list-status-badge [status]="list().status" />
            </span>
            <zx-progress-bar
                [label]="detail.listProgressLabel"
                [slim]="true"
                [value]="bar()"
                [valueText]="progress()"
            />
            <span class="flex flex-col gap-1">
                <span
                    class="font-label text-label-lg text-on-surface"
                    data-testid="progress"
                    [zxValueFlash]="list().purchasedCount"
                    [zxValueFlashKey]="'list:' + list().id"
                    >{{ empty() ? detail.noItemsYet : progress() }}</span
                >
                <span
                    class="font-mono text-body-md font-normal tabular-nums text-on-surface"
                    data-testid="spent"
                    [zxValueFlash]="list().spentInCents"
                    [zxValueFlashKey]="'spent:' + list().id"
                    >{{ spent() }}</span
                >
            </span>
            <span class="flex items-center justify-between gap-gutter-sm border-t border-outline-variant pt-gutter-sm">
                <span
                    class="min-w-0 font-label text-label-sm text-on-surface-variant [overflow-wrap:anywhere]"
                    data-testid="created"
                    >{{ creator() }} · {{ list().createdAt | zxDate }}</span
                >
                <span class="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true"
                    >chevron_right</span
                >
            </span>
        </a>
    `,
})
export class ListCardComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);

    readonly list = input.required<ShoppingList>();

    protected readonly texts = SHOPPING_TEXTS.index;
    protected readonly detail = SHOPPING_TEXTS.detail;
    protected readonly empty = computed(() => this.list().itemCount === 0);
    protected readonly bar = computed(() => barValue(this.list()));
    protected readonly progress = computed(() =>
        this.texts.progress(this.list().purchasedCount, this.list().itemCount),
    );
    protected readonly spent = computed(() => this.texts.spent(formatMoney(this.list().spentInCents)));
    protected readonly creator = computed(() => {
        const by = this.list().createdBy;
        return this.texts.createdBy(by === this.auth.user()?.id ? SHOPPING_TEXTS.you : this.directory.nameOf(by));
    });
}
