import { ChangeDetectionStrategy, Component, inject, input, output, signal, viewChild } from "@angular/core";
import { describeApiError, translateValidationMessage } from "@app/core/api";
import {
    AlertComponent,
    ButtonComponent,
    MoneyFieldComponent,
    NumericStepperComponent,
    TextFieldComponent,
} from "@app/shared";
import { buildItemBody, validateItemForm, type ItemErrors, type ShoppingListItem } from "./shopping-model";
import { ShoppingMutations } from "./shopping-mutations.service";
import { SHOPPING_LIMITS, SHOPPING_MESSAGES, SHOPPING_TEXTS } from "./shopping-texts";

export type ItemFormOutcome = "closed" | "forbidden" | "missing" | "unconfirmed";

type FieldKey = "name" | "quantity" | "estimate";

const SERVER_FIELDS: Record<string, FieldKey> = {
    name: "name",
    quantity: "quantity",
    estimatedPriceInCents: "estimate",
};

@Component({
    selector: "zx-item-form",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, MoneyFieldComponent, NumericStepperComponent, TextFieldComponent],
    host: { class: "block" },
    template: `
        <form
            class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
            novalidate
            data-testid="item-form"
            [attr.aria-label]="texts.title"
            (submit)="onSubmit($event)"
        >
            <h2 class="m-0 font-title text-title-md text-on-surface">{{ texts.title }}</h2>
            <div
                class="grid grid-cols-1 gap-gutter-md sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,12rem)] sm:items-start"
            >
                <zx-text-field
                    #nameField
                    [label]="texts.name"
                    autocomplete="off"
                    [value]="name()"
                    [invalid]="issue('name') !== null"
                    [touched]="attempted() || issue('name') !== null"
                    [errors]="errorsOf('name')"
                    (valueChange)="name.set($event)"
                />
                <zx-numeric-stepper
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
                <zx-money-field
                    [label]="texts.estimate"
                    [hint]="texts.estimateHint"
                    placeholder="0.00"
                    [value]="estimate()"
                    [invalid]="issue('estimate') !== null"
                    [touched]="attempted() || issue('estimate') !== null"
                    [errors]="errorsOf('estimate')"
                    (valueChange)="estimate.set($event)"
                />
            </div>
            <div class="grid empty:hidden" aria-live="polite">
                @if (formError(); as message) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0">
                            <zx-alert variant="error" data-testid="item-error">{{ message }}</zx-alert>
                        </div>
                    </div>
                }
            </div>
            <div class="grid empty:hidden" aria-live="polite">
                @if (announcement(); as note) {
                    <div class="zx-pane zx-pane-in-forward">
                        <p class="m-0 min-h-0 text-body-md text-success" data-testid="item-added-note">{{ note }}</p>
                    </div>
                }
            </div>
            <div class="flex justify-end">
                <button
                    zxButton
                    type="submit"
                    data-testid="item-submit"
                    [loading]="sending()"
                    [loadingLabel]="shopping.working"
                >
                    {{ texts.submit }}
                </button>
            </div>
        </form>
    `,
})
export class ItemFormComponent {
    private readonly mutations = inject(ShoppingMutations);
    private readonly nameField = viewChild.required<TextFieldComponent>("nameField");

    readonly listId = input.required<string>();
    readonly added = output<ShoppingListItem>();
    readonly problem = output<ItemFormOutcome>();

    protected readonly shopping = SHOPPING_TEXTS;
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

    focus(): void {
        this.nameField().focus();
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
