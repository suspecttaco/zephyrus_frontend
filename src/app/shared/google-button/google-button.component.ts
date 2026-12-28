import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";

export const GOOGLE_BUTTON_TEXTS = {
    label: "Continuar con Google",
    register: "Registrarse con Google",
    loading: "Abriendo Google…",
} as const;

@Component({
    selector: "zx-google-button",
    changeDetection: ChangeDetectionStrategy.OnPush,
    styleUrl: "./google-button.component.css",
    template: `
        <button
            type="button"
            class="transition-[box-shadow,opacity] duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:scale-[0.98] motion-reduce:active:scale-100"
            [attr.aria-busy]="loading() ? true : null"
            [attr.aria-disabled]="inert() ? true : null"
            (click)="press()"
        >
            @if (loading()) {
                <span
                    class="material-symbols-outlined spinner animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                    >progress_activity</span
                >
                <span>{{ texts.loading }}</span>
            } @else {
                <img src="/google-g.png" alt="" width="20" height="20" />
                <span>{{ label() }}</span>
            }
        </button>
    `,
})
export class GoogleButtonComponent {
    readonly loading = input(false);
    readonly blocked = input(false);
    readonly pressed = output();
    readonly label = input<string>(GOOGLE_BUTTON_TEXTS.label);

    protected readonly texts = GOOGLE_BUTTON_TEXTS;
    protected readonly inert = computed(() => this.loading() || this.blocked());

    protected press(): void {
        if (!this.inert()) {
            this.pressed.emit();
        }
    }
}
