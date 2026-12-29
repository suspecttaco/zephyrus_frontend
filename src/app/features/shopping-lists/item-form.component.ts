import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    effect,
    inject,
    input,
    output,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { describeApiError, translateValidationMessage } from "@app/core/api";
import {
    AlertComponent,
    currencySymbol,
    formatCurrency,
    formatLocale,
    moneyPlaceholder,
    NumericStepperComponent,
} from "@app/shared";
import { buildItemBody, validateItemForm, type ItemErrors, type ShoppingListItem } from "./shopping-model";
import { ShoppingMutations } from "./shopping-mutations.service";
import { SHOPPING_LIMITS, SHOPPING_MESSAGES, SHOPPING_TEXTS } from "./shopping-texts";

export type ItemFormOutcome = "closed" | "forbidden" | "missing" | "unconfirmed";

const FIELD =
    "w-full min-h-11 rounded border bg-surface-container-low px-gutter-md font-body text-body-md text-on-surface " +
    "placeholder:text-outline hover:border-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary " +
    "transition-colors duration-state-change";

type FieldKey = "name" | "quantity" | "estimate";

const SERVER_FIELDS: Record<string, FieldKey> = {
    name: "name",
    quantity: "quantity",
    estimatedPriceInCents: "estimate",
};

@Component({
    selector: "zx-item-form",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, NumericStepperComponent],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            [attr.aria-label]="texts.title"
        >
            <h2 class="m-0 font-headline text-title-lg text-on-surface">{{ texts.title }}</h2>
            <form
                class="grid grid-cols-1 items-end gap-gutter-md md:grid-cols-12"
                novalidate
                data-testid="item-form"
                [attr.aria-label]="texts.title"
                (submit)="onSubmit($event)"
            >
                <div class="flex min-w-0 flex-col gap-1 md:col-span-6">
                    <label for="item-name" class="font-label text-label-md text-on-surface">{{ texts.name }}</label>
                    <input
                        #nameInput
                        id="item-name"
                        type="text"
                        autocomplete="off"
                        [class]="fieldClasses('name')"
                        [class.zx-field-shake]="shaking() === 'name'"
                        [value]="name()"
                        [attr.placeholder]="texts.namePlaceholder"
                        [attr.aria-invalid]="issue('name') !== null ? 'true' : null"
                        [attr.aria-describedby]="issue('name') !== null ? 'item-name-error' : null"
                        (animationend)="shaking.set(null)"
                        (input)="name.set($any($event.target).value)"
                    />
                    @if (issue("name"); as message) {
                        <p id="item-name-error" class="zx-error-msg m-0 font-label text-label-md text-error">
                            {{ message }}
                        </p>
                    }
                </div>
                <zx-numeric-stepper
                    class="md:col-span-3"
                    look="fluid"
                    [label]="texts.quantity"
                    [minValue]="min"
                    [maxValue]="max"
                    [decrementLabel]="texts.decrement"
                    [incrementLabel]="texts.increment"
                    [value]="quantity()"
                    [invalid]="issue('quantity') !== null"
                    [touched]="attempted() || issue('quantity') !== null"
                    [errors]="errorsOf('quantity')"
                    (valueChange)="quantity.set($event)"
                />
                <div class="flex min-w-0 flex-col gap-1 md:col-span-3">
                    <label for="item-price" class="font-label text-label-md text-on-surface">{{
                        texts.estimate
                    }}</label>
                    <div class="relative flex items-center">
                        <span
                            class="pointer-events-none absolute left-gutter-md font-mono text-body-md text-on-surface-variant"
                            aria-hidden="true"
                            >{{ symbol }}</span
                        >
                        <input
                            id="item-price"
                            type="text"
                            inputmode="decimal"
                            autocomplete="off"
                            [class]="fieldClasses('estimate') + ' pl-8 font-mono tabular-nums'"
                            [class.zx-field-shake]="shaking() === 'estimate'"
                            [value]="estimate()"
                            [attr.placeholder]="placeholder"
                            [attr.aria-invalid]="issue('estimate') !== null ? 'true' : null"
                            [attr.aria-describedby]="issue('estimate') !== null ? 'item-price-error' : null"
                            (animationend)="shaking.set(null)"
                            (input)="estimate.set($any($event.target).value)"
                        />
                    </div>
                    @if (issue("estimate"); as message) {
                        <p id="item-price-error" class="zx-error-msg m-0 font-label text-label-md text-error">
                            {{ message }}
                        </p>
                    }
                </div>
                <div class="grid empty:hidden md:col-span-12" aria-live="polite">
                    @if (formError(); as message) {
                        <div class="zx-pane zx-pane-in-forward">
                            <div class="min-h-0">
                                <zx-alert variant="error" data-testid="item-error">{{ message }}</zx-alert>
                            </div>
                        </div>
                    }
                </div>
                <div class="grid empty:hidden md:col-span-12" aria-live="polite">
                    @if (announcement(); as note) {
                        <div class="zx-pane zx-pane-in-forward">
                            <p class="m-0 min-h-0 text-body-md text-success" data-testid="item-added-note">
                                {{ note }}
                            </p>
                        </div>
                    }
                </div>
                <div class="flex flex-wrap items-center justify-between gap-gutter-sm pt-1 md:col-span-12">
                    <span class="font-label text-label-sm text-on-surface-variant" data-testid="estimate-hint">{{
                        texts.estimateHint
                    }}</span>
                    <button
                        type="submit"
                        class="inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary transition duration-state-change hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-disabled:opacity-60 active:scale-[0.98] motion-reduce:active:scale-100"
                        data-testid="item-submit"
                        [attr.aria-busy]="sending() ? 'true' : null"
                        [attr.aria-disabled]="sending() ? 'true' : null"
                    >
                        @if (sending()) {
                            <span
                                class="material-symbols-outlined animate-spin text-title-md motion-reduce:animate-none"
                                aria-hidden="true"
                                >progress_activity</span
                            >
                            <span>{{ shopping.working }}</span>
                        } @else {
                            {{ texts.submit }}
                        }
                    </button>
                </div>
            </form>
        </section>
    `,
})
export class ItemFormComponent {
    private readonly mutations = inject(ShoppingMutations);
    private readonly nameInput = viewChild.required<ElementRef<HTMLInputElement>>("nameInput");
    private readonly shown = new Set<FieldKey>();

    readonly listId = input.required<string>();
    readonly added = output<ShoppingListItem>();
    readonly problem = output<ItemFormOutcome>();

    protected readonly shopping = SHOPPING_TEXTS;
    protected readonly symbol = currencySymbol(formatCurrency(), formatLocale());
    protected readonly placeholder = moneyPlaceholder(formatLocale());
    protected readonly shaking = signal<FieldKey | null>(null);
    protected readonly texts = SHOPPING_TEXTS.itemForm;
    protected readonly min = SHOPPING_LIMITS.minQuantity;
    protected readonly max = SHOPPING_LIMITS.maxQuantity;
    protected readonly name = signal("");
    protected readonly quantity = signal<number>(SHOPPING_LIMITS.minQuantity);
    protected readonly estimate = signal("");
    protected readonly attempted = signal(false);
    protected readonly sending = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly announcement = signal("");
    private readonly serverErrors = signal<Partial<Record<FieldKey, string>>>({});

    constructor() {
        effect(() => {
            const visible = (["name", "estimate"] as const).filter((field) => this.issue(field) !== null);
            untracked(() => {
                const fresh = visible.find((field) => !this.shown.has(field));
                this.shown.clear();
                visible.forEach((field) => this.shown.add(field));
                if (fresh !== undefined) {
                    this.shaking.set(fresh);
                }
            });
        });
    }

    private localErrors(): ItemErrors {
        return validateItemForm({ name: this.name(), quantity: this.quantity(), estimate: this.estimate() });
    }

    protected issue(field: FieldKey): string | null {
        const local = this.attempted() || (field === "name" && this.name().trim().length > SHOPPING_LIMITS.name);
        return (local ? this.localErrors()[field] : undefined) ?? this.serverErrors()[field] ?? null;
    }

    protected errorsOf(field: FieldKey) {
        const message = this.issue(field);
        return message === null ? [] : [{ kind: field, message }];
    }

    protected fieldClasses(field: FieldKey): string {
        return `${FIELD} ${this.issue(field) !== null ? "border-error" : "border-outline-variant"}`;
    }

    focus(): void {
        this.nameInput().nativeElement.focus();
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.sending()) {
            return;
        }
        this.sending.set(true);
        this.attempted.set(true);
        this.formError.set(null);
        this.announcement.set("");
        this.serverErrors.set({});
        const body = buildItemBody({ name: this.name(), quantity: this.quantity(), estimate: this.estimate() });
        if (body === null) {
            this.sending.set(false);
            return;
        }
        try {
            const outcome = await this.mutations.addItem(this.listId(), body);
            switch (outcome.kind) {
                case "ok":
                    this.reset();
                    this.announcement.set(this.texts.added);
                    this.added.emit(outcome.value);
                    this.focus();
                    return;
                case "invalid":
                    this.bind(outcome.fields, outcome.error);
                    return;
                case "conflict":
                    this.formError.set(SHOPPING_TEXTS.errors.itemClosed);
                    this.problem.emit("closed");
                    return;
                case "limited":
                    this.formError.set(describeApiError(outcome.error));
                    return;
                case "forbidden":
                    this.formError.set(SHOPPING_TEXTS.errors.itemForbidden);
                    this.problem.emit("forbidden");
                    return;
                case "notFound":
                    this.formError.set(SHOPPING_TEXTS.errors.listGone);
                    this.problem.emit("missing");
                    return;
                default:
                    this.formError.set(SHOPPING_TEXTS.errors.itemUnconfirmed);
                    this.problem.emit("unconfirmed");
            }
        } finally {
            this.sending.set(false);
        }
    }

    private reset(): void {
        this.name.set("");
        this.quantity.set(SHOPPING_LIMITS.minQuantity);
        this.estimate.set("");
        this.attempted.set(false);
        this.serverErrors.set({});
    }

    private bind(fields: Map<string, string[]>, error: unknown): void {
        const found: Partial<Record<FieldKey, string>> = {};
        for (const [field, messages] of fields) {
            const key = Object.hasOwn(SERVER_FIELDS, field) ? SERVER_FIELDS[field] : undefined;
            if (key !== undefined) {
                found[key] = translateValidationMessage(field, messages[0] ?? "", SHOPPING_MESSAGES);
            }
        }
        if (Object.keys(found).length === 0) {
            this.formError.set(describeApiError(error));
        }
        this.serverErrors.set(found);
    }
}
