import type { AnimationCallbackEvent } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    input,
    output,
    signal,
    untracked,
} from "@angular/core";
import {
    ButtonComponent,
    formatMoney,
    leavePane,
    MoneyFieldComponent,
    NumericStepperComponent,
    paneClass,
    parseMoney,
    SegmentedControlComponent,
    ValueFlashDirective,
    type SegmentedOption,
} from "@app/shared";
import { InstallmentActions } from "./installment-actions.service";
import {
    advanceCost,
    maxPrepayable,
    previewPrepay,
    type AdvanceInstallmentsBody,
    type InstallmentPurchase,
} from "./installment-model";
import { INSTALLMENT_TEXTS } from "./installments-texts";

type Mode = "count" | "amount";

@Component({
    selector: "zx-advance-panel",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ButtonComponent,
        MoneyFieldComponent,
        NumericStepperComponent,
        SegmentedControlComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <form
            class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface-container-low p-gutter-md"
            novalidate
            (submit)="onSubmit($event)"
        >
            <h3 class="font-title text-title-md text-on-surface">{{ texts.advanceTitle }}</h3>
            <zx-segmented-control
                [label]="texts.modeLabel"
                [options]="modeOptions()"
                [value]="mode()"
                (valueChange)="setMode($event)"
            />
            @if (!canAmount()) {
                <p class="zx-content-in text-body-md text-on-surface-variant">{{ texts.onlyOneLeft }}</p>
            }
            <div class="grid">
                @if (mode() === "count") {
                    <div [class]="paneClasses()" (animate.leave)="leaveBackward($event)">
                        <div class="flex min-h-0 flex-col gap-gutter-sm">
                            <zx-numeric-stepper
                                [label]="texts.countLabel"
                                [hint]="texts.maxCount(purchase().remainingInstallments, purchase().totalInstallments)"
                                [minValue]="1"
                                [maxValue]="purchase().remainingInstallments"
                                [decrementLabel]="texts.decrement"
                                [incrementLabel]="texts.increment"
                                [invalid]="countError() !== null"
                                [touched]="true"
                                [errors]="countErrors()"
                                [value]="count()"
                                (valueChange)="setCount($event)"
                            />
                            <p
                                class="w-fit rounded-sm text-body-md text-on-surface"
                                aria-live="polite"
                                [zxValueFlash]="countCost()"
                            >
                                {{ countPreview() }}
                                @if (settles()) {
                                    <strong class="font-title text-title-md">{{ texts.settlesPurchase }}</strong>
                                }
                            </p>
                        </div>
                    </div>
                } @else {
                    <div [class]="paneClasses()" (animate.leave)="leaveBackward($event)">
                        <div class="flex min-h-0 flex-col gap-gutter-sm">
                            <zx-money-field
                                [label]="texts.amountLabel"
                                [hint]="texts.maxAmount(maxAmountText())"
                                placeholder="0.00"
                                [invalid]="amountError() !== null"
                                [touched]="true"
                                [errors]="amountErrors()"
                                [value]="amountText()"
                                (valueChange)="setAmount($event)"
                            />
                            @if (amountPreview(); as preview) {
                                <p
                                    class="w-fit rounded-sm text-body-md text-on-surface"
                                    aria-live="polite"
                                    [zxValueFlash]="preview"
                                >
                                    {{ preview }}
                                </p>
                            }
                        </div>
                    </div>
                }
            </div>
            @if (conflict(); as message) {
                <p class="zx-error-msg text-body-md text-error" role="alert">{{ message }}</p>
            }
            <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                <button zxButton type="button" variant="secondary" (click)="closed.emit()">
                    {{ texts.closePanel }}
                </button>
                <button zxButton type="submit" [loading]="sending()" [loadingLabel]="texts.advancing">
                    {{ texts.advanceSubmit }}
                </button>
            </div>
        </form>
    `,
})
export class AdvancePanelComponent {
    private readonly actions = inject(InstallmentActions);

    readonly purchase = input.required<InstallmentPurchase>();
    readonly cardName = input.required<string>();
    readonly done = output<InstallmentPurchase>();
    readonly refreshed = output<InstallmentPurchase>();
    readonly gone = output();
    readonly closed = output();

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly mode = signal<Mode>("count");
    protected readonly count = signal(1);
    protected readonly amountText = signal("");
    protected readonly sending = signal(false);
    protected readonly conflict = signal<string | null>(null);
    protected readonly countError = signal<string | null>(null);
    protected readonly amountError = signal<string | null>(null);
    private readonly animate = signal(false);

    protected readonly maxAmount = computed(() => maxPrepayable(this.purchase()));
    protected readonly canAmount = computed(() => this.maxAmount() > 0);
    protected readonly maxAmountText = computed(() => formatMoney(this.maxAmount()));
    protected readonly modeOptions = computed<SegmentedOption[]>(() => [
        { value: "count", label: INSTALLMENT_TEXTS.byCount },
        { value: "amount", label: INSTALLMENT_TEXTS.byAmount, disabled: !this.canAmount() },
    ]);
    protected readonly paneClasses = computed(() => paneClass(this.animate() ? "forward" : null));
    protected readonly countErrors = computed(() => this.asErrors(this.countError()));
    protected readonly amountErrors = computed(() => this.asErrors(this.amountError()));
    protected readonly countCost = computed(() => advanceCost(this.purchase(), this.count()));
    protected readonly settles = computed(() => this.count() === this.purchase().remainingInstallments);
    protected readonly countPreview = computed(() =>
        INSTALLMENT_TEXTS.countPreview(formatMoney(this.countCost()), this.cardName(), this.count()),
    );
    protected readonly amountPreview = computed(() => {
        const amount = parseMoney(this.amountText());
        if (amount === null || amount > this.maxAmount()) {
            return null;
        }
        const { installments, partialInCents } = previewPrepay(this.purchase(), amount);
        return INSTALLMENT_TEXTS.amountPreview(installments, partialInCents > 0 ? formatMoney(partialInCents) : null);
    });

    constructor() {
        effect(() => {
            const remaining = this.purchase().remainingInstallments;
            const canAmount = this.canAmount();
            untracked(() => {
                if (this.count() > remaining) {
                    this.count.set(Math.max(1, remaining));
                }
                if (!canAmount && this.mode() === "amount") {
                    this.mode.set("count");
                }
            });
        });
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected setMode(value: string): void {
        this.animate.set(true);
        this.mode.set(value === "amount" ? "amount" : "count");
        this.clearErrors();
    }

    protected setCount(value: number): void {
        this.count.set(value);
        this.clearErrors();
    }

    protected setAmount(value: string): void {
        this.amountText.set(value);
        this.clearErrors();
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.sending()) {
            return;
        }
        const body = this.buildBody();
        if (body === null) {
            return;
        }
        this.clearErrors();
        this.sending.set(true);
        try {
            const outcome = await this.actions.advance(this.purchase(), body);
            switch (outcome.kind) {
                case "ok":
                    this.done.emit(outcome.purchase);
                    break;
                case "conflict":
                    this.conflict.set(outcome.message);
                    this.refreshed.emit(outcome.purchase);
                    break;
                case "invalid":
                    this.countError.set(outcome.fields["count"] ?? null);
                    this.amountError.set(outcome.fields["amountInCents"] ?? null);
                    this.conflict.set(outcome.general);
                    break;
                case "gone":
                    this.gone.emit();
                    break;
                case "error":
                    break;
            }
        } finally {
            this.sending.set(false);
        }
    }

    private buildBody(): AdvanceInstallmentsBody | null {
        if (this.mode() === "count") {
            return { count: this.count() };
        }
        const amount = parseMoney(this.amountText());
        if (amount === null) {
            this.amountError.set(INSTALLMENT_TEXTS.amountRequired);
            return null;
        }
        if (amount > this.maxAmount()) {
            this.amountError.set(INSTALLMENT_TEXTS.amountOverMax(this.maxAmountText()));
            return null;
        }
        return { amountInCents: amount };
    }

    private clearErrors(): void {
        this.countError.set(null);
        this.amountError.set(null);
        this.conflict.set(null);
    }

    private asErrors(message: string | null) {
        return message === null ? [] : [{ kind: "server", message }];
    }
}
