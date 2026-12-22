import type { AnimationCallbackEvent } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from "@angular/core";
import { ButtonComponent, DatePipe, leavePane, paneClass } from "@app/shared";
import { AdvancePanelComponent } from "./advance-panel.component";
import { InstallmentActions } from "./installment-actions.service";
import type { CycleConflict, InstallmentPurchase } from "./installment-model";
import { INSTALLMENT_TEXTS } from "./installments-texts";

type Pending = "pay" | "cancel";

export const cycleLegendId = (purchaseId: string) => `cycle-${purchaseId}`;

@Component({
    selector: "zx-installment-actions",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AdvancePanelComponent, ButtonComponent, DatePipe],
    host: { "[class.block]": "!inline()", "[class.contents]": "inline()" },
    template: `
        @if (visible() || detail()) {
            <div [class]="rootClasses()">
                <div [class]="rowClasses()">
                    @if (detail()) {
                        <div class="flex flex-col gap-gutter-xs"><ng-content /></div>
                    }
                    @if (visible()) {
                        <div [class]="buttonsClasses()">
                            <button
                                zxButton
                                type="button"
                                [class]="buttonClasses()"
                                [class.rounded-full!]="pill() || detail()"
                                data-testid="pay"
                                [blocked]="cycleConflict() !== null || busy()"
                                [loading]="pending() === 'pay'"
                                [loadingLabel]="texts.pay"
                                [attr.aria-describedby]="cycleConflict() !== null ? legendId() : null"
                                (click)="pay()"
                            >
                                <span class="material-symbols-outlined" [class]="iconClasses()" aria-hidden="true"
                                    >payments</span
                                >
                                {{ texts.pay }}<span class="sr-only"> de {{ purchase().description }}</span>
                            </button>
                            <button
                                zxButton
                                type="button"
                                variant="secondary"
                                [class]="buttonClasses()"
                                [class.rounded-full!]="pill() || detail()"
                                data-testid="advance"
                                [blocked]="busy()"
                                [attr.aria-expanded]="panelOpen() ? 'true' : 'false'"
                                [attr.aria-controls]="panelId()"
                                (click)="togglePanel()"
                            >
                                <span class="material-symbols-outlined" [class]="iconClasses()" aria-hidden="true"
                                    >fast_forward</span
                                >
                                {{ texts.advance }}<span class="sr-only"> de {{ purchase().description }}</span>
                            </button>
                            <button
                                zxButton
                                type="button"
                                variant="secondary"
                                [class]="cancelClasses()"
                                [class.rounded-full!]="pill() || detail()"
                                data-testid="cancel-plan"
                                [blocked]="busy()"
                                [loading]="pending() === 'cancel'"
                                [loadingLabel]="texts.cancelPlan"
                                (click)="cancel()"
                            >
                                <span
                                    class="material-symbols-outlined text-error"
                                    [class]="iconClasses()"
                                    aria-hidden="true"
                                    >cancel</span
                                >
                                <span class="text-error">{{ texts.cancelPlan }}</span><span class="sr-only">
                                    de {{ purchase().description }}</span
                                >
                            </button>
                        </div>
                    }
                </div>
                @if (!detail()) {
                    @let conflict = cycleConflict();
                    @if (conflict !== null && purchase().nextChargeDate; as date) {
                        @for (reason of [conflict]; track reason) {
                            <p
                                class="zx-content-in text-body-md text-on-surface-variant"
                                [class]="inline() ? 'w-full' : 'sm:text-right'"
                                [id]="legendId()"
                                [attr.data-reason]="reason"
                                data-testid="cycle-legend"
                            >
                                {{ texts.cycleConflictLegend(reason, date | zxDate: "short") }}
                            </p>
                        }
                    }
                }
                <div class="grid empty:hidden" [class.w-full]="inline()">
                    @if (panelOpen()) {
                        <div [class]="panelClass" [id]="panelId()" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-advance-panel
                                    [purchase]="purchase()"
                                    [cardName]="cardName()"
                                    (done)="onDone($event)"
                                    (refreshed)="onRefreshed($event)"
                                    (gone)="gone.emit()"
                                    (closed)="panelOpen.set(false)"
                                />
                            </div>
                        </div>
                    }
                </div>
            </div>
        }
    `,
})
export class InstallmentActionsComponent {
    private readonly actions = inject(InstallmentActions);

    readonly purchase = input.required<InstallmentPurchase>();
    readonly cardName = input.required<string>();
    readonly cycleConflict = input<CycleConflict | null>(null);
    readonly canWrite = input(false);
    // La tarjeta del detalle de la cuenta dibuja los botones como píldoras.
    readonly pill = input(false);
    // En el detalle de la compra, la leyenda y el próximo cargo se proyectan a la izquierda de los botones.
    readonly detail = input(false);
    // La lista de todas las tarjetas deja los tres botones en una fila que envuelve, a todos los anchos.
    readonly inline = input(false);
    readonly changed = output<InstallmentPurchase>();
    readonly gone = output();

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly panelClass = paneClass("forward");
    protected readonly panelOpen = signal(false);
    protected readonly pending = signal<Pending | null>(null);
    protected readonly visible = computed(() => this.canWrite() && this.purchase().active);
    protected readonly busy = computed(() => this.actions.isBusy(this.purchase().id));
    protected readonly legendId = computed(() => cycleLegendId(this.purchase().id));
    // En la lista el contenedor desaparece: los botones comparten la fila de la tarjeta y la leyenda y el panel ocupan su ancho completo.
    protected readonly rootClasses = computed(() =>
        this.inline() ? "contents" : `flex flex-col ${this.detail() ? "gap-gutter-md" : "gap-gutter-sm"}`,
    );
    protected readonly rowClasses = computed(() =>
        this.inline()
            ? "contents"
            : this.detail()
              ? "flex flex-col justify-between gap-gutter-md lg:flex-row lg:items-center"
              : "flex flex-col",
    );
    protected readonly buttonsClasses = computed(() =>
        this.detail() || this.inline()
            ? "flex flex-wrap items-center gap-gutter-sm"
            : "flex flex-col gap-gutter-sm sm:flex-row sm:flex-wrap sm:justify-end",
    );
    protected readonly buttonClasses = computed(() => (this.detail() || this.inline() ? "" : "w-full sm:w-auto"));
    protected readonly cancelClasses = computed(() =>
        this.detail() || this.inline() ? "hover:bg-error-container!" : "w-full sm:w-auto",
    );
    protected readonly iconClasses = computed(() => "text-[18px]");
    protected readonly panelId = computed(() => `advance-${this.purchase().id}`);

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected togglePanel(): void {
        if (!this.busy()) {
            this.panelOpen.update((open) => !open);
        }
    }

    protected async pay(): Promise<void> {
        if (this.cycleConflict() !== null || this.busy()) {
            return;
        }
        this.pending.set("pay");
        try {
            this.apply(await this.actions.pay(this.purchase(), this.cardName()));
        } finally {
            this.pending.set(null);
        }
    }

    protected async cancel(): Promise<void> {
        if (this.busy()) {
            return;
        }
        this.pending.set("cancel");
        try {
            this.apply(await this.actions.cancel(this.purchase(), this.cardName()));
        } finally {
            this.pending.set(null);
        }
    }

    protected onDone(purchase: InstallmentPurchase): void {
        this.panelOpen.set(false);
        this.changed.emit(purchase);
    }

    protected onRefreshed(purchase: InstallmentPurchase): void {
        if (!purchase.active) {
            this.panelOpen.set(false);
        }
        this.changed.emit(purchase);
    }

    private apply(outcome: Awaited<ReturnType<InstallmentActions["pay"]>>): void {
        if (outcome.kind === "updated" || outcome.kind === "refreshed") {
            this.changed.emit(outcome.purchase);
        } else if (outcome.kind === "gone") {
            this.gone.emit();
        }
    }
}
