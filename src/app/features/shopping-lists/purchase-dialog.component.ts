import { DIALOG_DATA, Dialog, DialogConfig, DialogRef } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { filter, firstValueFrom } from "rxjs";
import { describeApiError, translateValidationMessage } from "@app/core/api";
import { AlertComponent, ButtonComponent, formatMoney, MoneyFieldComponent } from "@app/shared";
import { toCents, validatePurchase, type ShoppingListItem } from "./shopping-model";
import { ShoppingMutations } from "./shopping-mutations.service";
import { SHOPPING_MESSAGES, SHOPPING_TEXTS } from "./shopping-texts";

export interface PurchaseDialogData {
    listId: string;
    item: ShoppingListItem;
}

export type PurchaseResult =
    | { kind: "purchased"; item: ShoppingListItem }
    | { kind: "stale"; notice: string }
    | { kind: "unconfirmed" }
    | { kind: "closed" };

const EXIT_MS = 200;
const TITLE_ID = "zx-purchase-dialog-title";

@Component({
    selector: "zx-purchase-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, MoneyFieldComponent, RouterLink],
    host: {
        class: "block w-[calc(100vw-2rem)] max-w-md bg-surface border border-outline-variant rounded p-gutter-lg shadow-lg",
        "[class.zx-surface-in]": "!closing()",
        "[class.zx-surface-out]": "closing()",
    },
    template: `
        <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
            <h2 [id]="titleId" class="m-0 font-title text-title-lg text-on-surface [overflow-wrap:anywhere]">
                {{ texts.title(data.item.name) }}
            </h2>
            @if (estimate(); as hint) {
                <p class="m-0 text-body-md text-on-surface-variant" data-testid="estimate-hint">{{ hint }}</p>
            }
            <zx-money-field
                data-autofocus
                [label]="texts.price"
                [hint]="texts.priceHelp(data.item.quantity)"
                [value]="price()"
                [invalid]="issue() !== null"
                [touched]="attempted() || issue() !== null"
                [errors]="errors()"
                (valueChange)="price.set($event)"
            />
            <zx-alert variant="warning" icon="lock" data-testid="definitive-note">{{ texts.definitive }}</zx-alert>
            <p class="m-0 text-body-md text-on-surface-variant" data-testid="no-expense-note">
                {{ texts.noExpense }}
                <a class="text-primary underline" routerLink="/gastos-grupo">{{ texts.expensesLink }}</a>
            </p>
            <div class="grid empty:hidden" aria-live="polite">
                @if (formError(); as message) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0">
                            <zx-alert variant="error" data-testid="purchase-error">{{ message }}</zx-alert>
                        </div>
                    </div>
                }
            </div>
            <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                <button
                    zxButton
                    type="button"
                    variant="secondary"
                    data-testid="purchase-cancel"
                    (click)="finish({ kind: 'closed' })"
                >
                    {{ shopping.cancel }}
                </button>
                <button
                    zxButton
                    type="submit"
                    data-testid="purchase-submit"
                    [loading]="sending()"
                    [loadingLabel]="shopping.working"
                >
                    {{ texts.submit }}
                </button>
            </div>
        </form>
    `,
})
export class PurchaseDialogComponent {
    private readonly ref = inject<DialogRef<PurchaseResult, PurchaseDialogComponent>>(DialogRef);
    private readonly mutations = inject(ShoppingMutations);
    protected readonly data = inject<PurchaseDialogData>(DIALOG_DATA);

    protected readonly shopping = SHOPPING_TEXTS;
    protected readonly texts = SHOPPING_TEXTS.purchase;
    protected readonly titleId = TITLE_ID;
    protected readonly price = signal("");
    protected readonly attempted = signal(false);
    protected readonly sending = signal(false);
    protected readonly closing = signal(false);
    protected readonly formError = signal<string | null>(null);
    private readonly serverPrice = signal<string | null>(null);

    // El estimado es solo una pista: el servidor pide el total del producto completo y el estimado no dice si es por pieza.
    protected readonly estimate = () => {
        const cents = this.data.item.estimatedPriceInCents;
        return cents === null ? null : this.texts.estimateHint(formatMoney(cents));
    };
    protected readonly issue = (): string | null =>
        (this.attempted() ? validatePurchase(this.price()) : null) ?? this.serverPrice();
    protected readonly errors = () => {
        const message = this.issue();
        return message === null ? [] : [{ kind: "price", message }];
    };

    constructor() {
        this.ref.backdropClick.subscribe(() => {
            void this.finish({ kind: "closed" });
        });
        this.ref.keydownEvents.pipe(filter((event) => event.key === "Escape")).subscribe((event) => {
            event.preventDefault();
            void this.finish({ kind: "closed" });
        });
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.sending()) {
            return;
        }
        this.sending.set(true);
        this.attempted.set(true);
        this.formError.set(null);
        this.serverPrice.set(null);
        const cents = toCents(this.price());
        if (cents === null) {
            this.sending.set(false);
            return;
        }
        try {
            const outcome = await this.mutations.purchase(this.data.listId, this.data.item.id, cents);
            switch (outcome.kind) {
                case "ok":
                    await this.finish({ kind: "purchased", item: outcome.value });
                    return;
                case "invalid": {
                    const messages = outcome.fields.get("priceInCents");
                    if (messages === undefined) {
                        this.formError.set(describeApiError(outcome.error));
                    } else {
                        this.serverPrice.set(
                            translateValidationMessage("priceInCents", messages[0] ?? "", SHOPPING_MESSAGES),
                        );
                    }
                    return;
                }
                case "limited":
                    this.formError.set(describeApiError(outcome.error));
                    return;
                case "forbidden":
                    this.formError.set(SHOPPING_TEXTS.errors.buyForbidden);
                    return;
                case "conflict":
                    await this.finish({ kind: "stale", notice: SHOPPING_TEXTS.errors.buyConflict });
                    return;
                case "notFound":
                    await this.finish({ kind: "stale", notice: SHOPPING_TEXTS.errors.buyMissing });
                    return;
                default:
                    await this.finish({ kind: "unconfirmed" });
            }
        } finally {
            this.sending.set(false);
        }
    }

    protected async finish(result: PurchaseResult): Promise<void> {
        if (this.closing()) {
            return;
        }
        this.closing.set(true);
        this.ref.overlayRef.backdropElement?.classList.add("zx-scrim-out");
        await new Promise((resolve) => setTimeout(resolve, EXIT_MS));
        this.ref.close(result);
    }
}

@Injectable({ providedIn: "root" })
export class PurchaseDialogService {
    private readonly dialog = inject(Dialog);

    async open(data: PurchaseDialogData): Promise<PurchaseResult> {
        const config = Object.assign(
            new DialogConfig<PurchaseDialogData, DialogRef<PurchaseResult, PurchaseDialogComponent>>(),
            {
                data,
                role: "dialog",
                ariaModal: true,
                ariaLabelledBy: TITLE_ID,
                autoFocus: "[data-autofocus] input",
                restoreFocus: true,
                hasBackdrop: true,
                backdropClass: "zx-scrim",
                disableClose: true,
                closeOnNavigation: true,
                closeOnDestroy: true,
            },
        );
        const ref = this.dialog.open<PurchaseResult, PurchaseDialogData, PurchaseDialogComponent>(
            PurchaseDialogComponent,
            config,
        );
        const result = await firstValueFrom(ref.closed, { defaultValue: undefined });
        return result ?? { kind: "closed" };
    }
}
