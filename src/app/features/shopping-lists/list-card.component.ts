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
    host: { class: "block" },
    template: `
        <a
            class="flex min-h-11 flex-col gap-gutter-sm rounded border border-outline-variant bg-surface p-gutter-lg transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            [routerLink]="['/listas', list().id]"
            [attr.aria-label]="texts.open(list().name)"
            data-testid="list-card"
        >
            <span class="flex items-start justify-between gap-gutter-sm">
                <span
                    class="min-w-0 font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                    data-testid="name"
                    >{{ list().name }}</span
                >
                <zx-list-status-badge [status]="list().status" />
            </span>
            <zx-progress-bar [label]="detail.listProgressLabel" [value]="bar()" [valueText]="progress()" />
            <span
                class="font-label text-label-lg text-on-surface"
                data-testid="progress"
                [zxValueFlash]="list().purchasedCount"
                [zxValueFlashKey]="'list:' + list().id"
                >{{ empty() ? detail.noItemsYet : progress() }}</span
            >
            <span
                class="font-label text-label-lg text-on-surface"
                data-testid="spent"
                [zxValueFlash]="list().spentInCents"
                [zxValueFlashKey]="'spent:' + list().id"
                >{{ spent() }}</span
            >
            <span class="text-body-md text-on-surface-variant" data-testid="created"
                >{{ creator() }} · {{ list().createdAt | zxDate }}</span
            >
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
