import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type StepState = "reached" | "current" | "pending" | "unreached";

export interface StepperStep {
    id: string;
    label: string;
    icon?: string;
    meta?: string | null;
    tone?: "error";
}

const STATE_LABELS = {
    reached: "alcanzado",
    current: "actual",
    pending: "pendiente",
    unreached: "no alcanzado",
} satisfies Record<StepState, string>;

const MARKER =
    "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border font-label text-label-lg transition-colors duration-state-change";

const MARKERS: Record<StepState, string> = {
    reached: "border-primary bg-primary text-on-primary",
    current: "border-primary bg-surface text-primary ring-2 ring-primary",
    pending: "border-outline-variant bg-surface text-on-surface-variant",
    unreached: "border-dashed border-outline-variant bg-surface-container text-on-surface-variant",
};

const ERROR_MARKERS: Partial<Record<StepState, string>> = {
    reached: "border-error bg-error text-on-error",
    current: "border-error bg-surface text-error ring-2 ring-error",
};

interface StepView {
    id: string;
    label: string;
    meta: string | null;
    state: StepState;
    markerClass: string;
    glyph: string | null;
    number: number;
    aria: string;
    filled: boolean;
}

@Component({
    selector: "zx-stepper",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <ol class="m-0 flex list-none flex-col p-0 md:flex-row" [attr.aria-label]="label()">
            @for (step of views(); track step.id; let last = $last) {
                <li
                    class="flex gap-gutter-md md:min-w-0 md:flex-1 md:flex-col md:gap-gutter-sm"
                    data-testid="step"
                    [attr.data-state]="step.state"
                    [attr.aria-current]="step.state === 'current' ? 'step' : null"
                    [attr.aria-label]="step.aria"
                >
                    <div class="flex flex-col items-center md:flex-row" aria-hidden="true">
                        <span [class]="step.markerClass" data-testid="step-marker">
                            @if (step.glyph; as glyph) {
                                <span class="material-symbols-outlined text-title-md">{{ glyph }}</span>
                            } @else {
                                {{ step.number }}
                            }
                        </span>
                        @if (!last) {
                            <span
                                class="min-h-6 w-0.5 flex-1 transition-colors duration-state-change md:h-0.5 md:min-h-0 md:w-auto"
                                [class]="step.filled ? 'bg-primary' : 'bg-outline-variant'"
                                data-testid="step-connector"
                            ></span>
                        }
                    </div>
                    <div class="flex min-w-0 flex-col gap-gutter-xs pb-gutter-md md:pb-0 md:pr-gutter-sm">
                        <span
                            class="font-label text-label-lg [overflow-wrap:anywhere]"
                            [class]="step.state === 'current' ? 'text-on-surface' : 'text-on-surface-variant'"
                            >{{ step.label }}</span
                        >
                        @if (step.meta; as meta) {
                            <span class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]">{{
                                meta
                            }}</span>
                        }
                    </div>
                </li>
            }
        </ol>
    `,
})
export class StepperComponent {
    readonly steps = input.required<readonly StepperStep[]>();
    readonly current = input.required<string>();
    readonly label = input.required<string>();
    readonly reached = input<ReadonlySet<string>>(new Set());
    readonly unreached = input<ReadonlySet<string>>(new Set());

    protected readonly views = computed<StepView[]>(() => {
        const steps = this.steps();
        const current = this.current();
        const reached = this.reached();
        const unreached = this.unreached();
        const states = steps.map<StepState>((step) => {
            if (step.id === current) {
                return "current";
            }
            if (reached.has(step.id)) {
                return "reached";
            }
            return unreached.has(step.id) ? "unreached" : "pending";
        });
        return steps.map((step, index) => {
            const state = states[index];
            const next = states.at(index + 1);
            const marker = (step.tone === "error" ? ERROR_MARKERS[state] : undefined) ?? MARKERS[state];
            let glyph: string | null = null;
            if (state === "reached") {
                glyph = "check";
            } else if (state === "unreached") {
                glyph = "remove";
            } else if (state === "current") {
                glyph = step.icon ?? null;
            }
            const meta = step.meta ?? null;
            const base = `Paso ${String(index + 1)} de ${String(steps.length)}: ${step.label}, ${STATE_LABELS[state]}`;
            return {
                id: step.id,
                label: step.label,
                meta,
                state,
                markerClass: `${MARKER} ${marker}`,
                glyph,
                number: index + 1,
                aria: meta === null ? base : `${base}. ${meta}`,
                filled:
                    state !== "pending" &&
                    state !== "unreached" &&
                    next !== undefined &&
                    next !== "pending" &&
                    next !== "unreached",
            };
        });
    });
}
