import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type ProgressState = "reached" | "current" | "pending" | "unreached";

export interface ProgressStep {
    id: string;
    label: string;
    meta: string;
    state: ProgressState;
}

const STATE_LABELS = {
    reached: "alcanzado",
    current: "actual",
    pending: "pendiente",
    unreached: "no alcanzado",
} satisfies Record<ProgressState, string>;

const ITEM = "flex flex-col gap-1 rounded-md border p-gutter-sm transition-colors duration-state-change";
const MARKER =
    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-label-sm transition-colors duration-state-change";

const ITEMS: Record<ProgressState, string> = {
    reached: "border-outline-variant bg-surface-container-low",
    current: "border-primary bg-primary-container/40",
    pending: "border-outline-variant bg-surface",
    unreached: "border-outline-variant bg-surface",
};

const MARKERS: Record<ProgressState, string> = {
    reached: "bg-primary text-on-primary",
    current: "border-2 border-primary bg-surface font-medium text-primary",
    pending: "bg-surface-container text-on-surface-variant",
    unreached: "bg-surface-container text-on-surface-variant",
};

const LABELS: Record<ProgressState, string> = {
    reached: "text-on-surface",
    current: "font-semibold text-primary",
    pending: "text-on-surface-variant",
    unreached: "text-on-surface-variant",
};

const METAS: Record<ProgressState, string> = {
    reached: "text-on-surface-variant",
    current: "text-on-primary-container",
    pending: "text-on-surface-variant",
    unreached: "text-on-surface-variant",
};

@Component({
    selector: "zx-settlement-progress",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <ol class="m-0 grid list-none grid-cols-1 gap-gutter-sm p-0 sm:grid-cols-5" [attr.aria-label]="label()">
            @for (step of views(); track step.id) {
                <li
                    [class]="step.item"
                    data-testid="step"
                    [attr.data-state]="step.state"
                    [attr.aria-current]="step.state === 'current' ? 'step' : null"
                    [attr.aria-label]="step.aria"
                >
                    <div class="flex items-center gap-gutter-xs">
                        <span [class]="step.marker" data-testid="step-marker">{{ step.number }}</span>
                        <span
                            class="min-w-0 font-label text-label-md [overflow-wrap:anywhere]"
                            [class]="step.labelClass"
                            >{{ step.label }}</span
                        >
                    </div>
                    <span
                        class="pl-7 font-label text-label-sm [overflow-wrap:anywhere]"
                        [class]="step.metaClass"
                        data-testid="step-meta"
                        >{{ step.meta }}</span
                    >
                </li>
            }
        </ol>
    `,
})
export class SettlementProgressComponent {
    readonly steps = input.required<readonly ProgressStep[]>();
    readonly label = input.required<string>();

    protected readonly views = computed(() => {
        const steps = this.steps();
        return steps.map((step, index) => ({
            ...step,
            number: index + 1,
            item: `${ITEM} ${ITEMS[step.state]}`,
            marker: `${MARKER} ${MARKERS[step.state]}`,
            labelClass: LABELS[step.state],
            metaClass: METAS[step.state],
            aria: `Paso ${String(index + 1)} de ${String(steps.length)}: ${step.label}, ${STATE_LABELS[step.state]}. ${step.meta}`,
        }));
    });
}
