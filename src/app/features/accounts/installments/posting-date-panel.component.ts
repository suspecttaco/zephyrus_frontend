import type { AnimationCallbackEvent, ElementRef } from "@angular/core";
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    Injector,
    input,
    linkedSignal,
    output,
    signal,
    viewChild,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    AlertComponent,
    ButtonComponent,
    DateFieldComponent,
    formatMoney,
    leavePane,
    modalLink,
    paneClass,
    TIME_ZONE,
} from "@app/shared";
import { InstallmentActions, type PostingOutcome } from "./installment-actions.service";
import {
    canReschedule,
    effectivePosting,
    formatPostingDate,
    postingDateProblem,
    postingRange,
    purchaseDay,
    type InstallmentPurchase,
    type PostingChange,
} from "./installment-model";
import { INSTALLMENT_TEXTS } from "./installments-texts";
import { PostingWarningComponent } from "./posting-warning.component";

@Component({
    selector: "zx-posting-date-panel",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, DateFieldComponent, PostingWarningComponent, RouterLink],
    host: { class: "flex flex-col gap-gutter-sm" },
    template: `
        <div class="flex flex-wrap items-center gap-gutter-sm">
            <p class="font-body text-body-md tabular-nums text-on-surface-variant" data-testid="posting-date">
                {{ line() }}
            </p>
            @if (editable()) {
                <button
                    zxButton
                    type="button"
                    variant="secondary"
                    class="rounded-full!"
                    data-testid="change-posting"
                    [blocked]="busy()"
                    [attr.aria-expanded]="open() ? 'true' : 'false'"
                    [attr.aria-controls]="panelId()"
                    (click)="toggle()"
                >
                    {{ texts.changePosting }}
                </button>
            }
        </div>
        <div class="grid empty:hidden">
            @if (open() && editable()) {
                <div [class]="paneClasses" [id]="panelId()" (animate.leave)="leaveBackward($event)">
                    <div class="min-h-0">
                        <form
                            class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface-container-low p-gutter-md"
                            novalidate
                            (submit)="onSubmit($event)"
                        >
                            <zx-date-field
                                class="sm:max-w-xs"
                                [label]="texts.postedDate"
                                [min]="range().min"
                                [max]="range().max"
                                [value]="date()"
                                [disabled]="sending() !== null"
                                [errors]="errors()"
                                [invalid]="errors().length > 0"
                                [touched]="true"
                                (valueChange)="setDate($event)"
                            />
                            <div class="grid empty:hidden">
                                @if (review(); as change) {
                                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                        <div class="min-h-0">
                                            <div
                                                #reviewRegion
                                                tabindex="-1"
                                                role="region"
                                                class="flex flex-col gap-gutter-sm rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                [attr.aria-label]="texts.reviewRegion"
                                            >
                                                <ul
                                                    class="m-0 flex list-none flex-col gap-gutter-xs p-0 font-body text-body-md tabular-nums text-on-surface"
                                                    data-testid="posting-changes"
                                                >
                                                    @for (text of changeLines(); track text) {
                                                        <li>{{ text }}</li>
                                                    }
                                                </ul>
                                                @if (change.warnings.length > 0) {
                                                    <zx-posting-warning
                                                        [warnings]="change.warnings"
                                                        [balanceInFavorInCents]="change.balanceInFavorInCents"
                                                    />
                                                }
                                            </div>
                                        </div>
                                    </div>
                                }
                            </div>
                            <div class="grid empty:hidden">
                                @if (categoryBlocked()) {
                                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                        <div class="min-h-0">
                                            <zx-alert variant="error">
                                                {{ texts.postingCategoryArchived }}
                                                <a
                                                    class="rounded font-label text-label-lg underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                    data-testid="edit-from-posting"
                                                    [routerLink]="editLink()"
                                                    [relativeTo]="null"
                                                    queryParamsHandling="preserve"
                                                    >{{ texts.editPurchase }}</a
                                                >
                                            </zx-alert>
                                        </div>
                                    </div>
                                }
                                @if (failure(); as message) {
                                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                        <div class="min-h-0">
                                            <zx-alert variant="error">{{ message }}</zx-alert>
                                        </div>
                                    </div>
                                }
                            </div>
                            <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                                <button
                                    zxButton
                                    type="button"
                                    variant="secondary"
                                    data-testid="close-posting"
                                    [blocked]="sending() === 'save'"
                                    (click)="close()"
                                >
                                    {{ texts.closePanel }}
                                </button>
                                @if (review() === null) {
                                    <button
                                        zxButton
                                        type="submit"
                                        data-testid="review-posting"
                                        [blocked]="!reviewable()"
                                        [loading]="sending() === 'review'"
                                        [loadingLabel]="texts.reviewing"
                                    >
                                        {{ texts.reviewChanges }}
                                    </button>
                                } @else {
                                    <button
                                        zxButton
                                        type="submit"
                                        data-testid="save-posting"
                                        [loading]="sending() === 'save'"
                                        [loadingLabel]="texts.savingDate"
                                    >
                                        {{ texts.saveDate }}
                                    </button>
                                }
                            </div>
                        </form>
                    </div>
                </div>
            }
        </div>
    `,
})
export class PostingDatePanelComponent {
    private readonly actions = inject(InstallmentActions);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly injector = inject(Injector);
    private readonly reviewRegion = viewChild<ElementRef<HTMLElement>>("reviewRegion");

    readonly purchase = input.required<InstallmentPurchase>();
    readonly canWrite = input(false);
    readonly changed = output<InstallmentPurchase>();
    readonly gone = output();

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly paneClasses = paneClass("forward");
    protected readonly open = signal(false);
    protected readonly date = signal("");
    protected readonly sending = signal<"review" | "save" | null>(null);
    protected readonly failure = signal<string | null>(null);
    private readonly rejected = signal(false);
    protected readonly review = linkedSignal<InstallmentPurchase, PostingChange | null>({
        source: this.purchase,
        computation: () => null,
    });

    protected readonly categoryBlocked = linkedSignal<InstallmentPurchase, boolean>({
        source: this.purchase,
        computation: () => false,
    });
    protected readonly editLink = computed(() => modalLink("compras", this.purchase().id, "editar"));

    private readonly current = computed(() => effectivePosting(this.purchase(), this.timeZone));
    private readonly day = computed(() => purchaseDay(this.purchase().startDate, this.timeZone));
    protected readonly range = computed(() => postingRange(this.day()));
    protected readonly panelId = computed(() => `posting-${this.purchase().id}`);
    protected readonly line = computed(() => INSTALLMENT_TEXTS.postingLine(formatPostingDate(this.current())));
    protected readonly editable = computed(() => this.canWrite() && canReschedule(this.purchase()));
    protected readonly busy = computed(() => this.actions.isBusy(this.purchase().id));
    private readonly problem = computed(() => postingDateProblem(this.date(), this.day()));
    protected readonly reviewable = computed(
        () => this.problem() === null && this.date() !== this.current() && !this.busy(),
    );
    protected readonly errors = computed(() => {
        const problem = this.rejected() ? "range" : this.problem();
        if (problem === null) {
            return [];
        }
        const { min, max } = this.range();
        const message =
            problem === "invalid"
                ? INSTALLMENT_TEXTS.postedInvalid
                : INSTALLMENT_TEXTS.postedRange(formatPostingDate(min), formatPostingDate(max));
        return [{ kind: "postedDate", message }];
    });
    protected readonly changeLines = computed(() => {
        const change = this.review();
        if (change === null) {
            return [];
        }
        const { moved, removed, created } = change.changes;
        const { purchase } = change;
        return [
            ...moved.map((item) =>
                INSTALLMENT_TEXTS.movedLine(
                    item.installmentNumber,
                    formatMoney(item.amountInCents),
                    formatPostingDate(item.from),
                    formatPostingDate(item.to),
                ),
            ),
            ...removed.map((item) =>
                INSTALLMENT_TEXTS.removedLine(
                    item.installmentNumber,
                    formatMoney(item.amountInCents),
                    formatPostingDate(item.date),
                ),
            ),
            ...created.map((item) =>
                INSTALLMENT_TEXTS.createdLine(
                    item.installmentNumber,
                    formatMoney(item.amountInCents),
                    formatPostingDate(item.date),
                ),
            ),
            purchase.nextChargeDate === null
                ? INSTALLMENT_TEXTS.willSettle
                : INSTALLMENT_TEXTS.nextChargeLine(formatPostingDate(purchase.nextChargeDate)),
            ...(this.purchase().status === "SETTLED" && purchase.status === "ACTIVE"
                ? [INSTALLMENT_TEXTS.willReactivate]
                : []),
        ];
    });

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected toggle(): void {
        if (this.busy()) {
            return;
        }
        if (this.open()) {
            this.close();
            return;
        }
        this.date.set(this.current());
        this.clear();
        this.open.set(true);
    }

    protected close(): void {
        this.open.set(false);
        this.clear();
    }

    protected setDate(value: string): void {
        this.date.set(value);
        this.clear();
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        const saving = this.review() !== null;
        if (this.sending() !== null || this.busy() || (!saving && !this.reviewable())) {
            return;
        }
        const date = this.date();
        const purchase = this.purchase();
        this.failure.set(null);
        this.sending.set(saving ? "save" : "review");
        try {
            const outcome = saving
                ? await this.actions.changePosting(purchase, date)
                : await this.actions.previewPosting(purchase, date);
            this.apply(outcome, saving, date);
        } finally {
            this.sending.set(null);
        }
    }

    private apply(outcome: PostingOutcome, saving: boolean, date: string): void {
        switch (outcome.kind) {
            case "ok":
                if (saving) {
                    this.close();
                    this.changed.emit(outcome.change.purchase);
                } else if (this.date() === date) {
                    this.review.set(outcome.change);
                    afterNextRender(() => this.reviewRegion()?.nativeElement.focus(), { injector: this.injector });
                }
                break;
            case "conflict":
                this.review.set(null);
                this.failure.set(outcome.message);
                if (outcome.purchase !== null) {
                    this.changed.emit(outcome.purchase);
                }
                break;
            case "archived-category":
                this.review.set(null);
                this.categoryBlocked.set(true);
                break;
            case "invalid":
                this.review.set(null);
                this.rejected.set(true);
                break;
            case "gone":
                this.gone.emit();
                break;
            case "error":
                this.failure.set(outcome.message);
                break;
            case "busy":
                break;
        }
    }

    private clear(): void {
        this.review.set(null);
        this.failure.set(null);
        this.rejected.set(false);
        this.categoryBlocked.set(false);
    }
}
