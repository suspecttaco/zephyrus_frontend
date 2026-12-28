import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";

export const GOOGLE_BUTTON_TEXTS = { label: "Continuar con Google", loading: "Abriendo Google…" } as const;

@Component({
    selector: "zx-google-button",
    changeDetection: ChangeDetectionStrategy.OnPush,
    styleUrl: "./google-button.component.css",
    template: `
        <button
            [attr.type]="form() ? 'submit' : 'button'"
            [attr.form]="form()"
            class="transition-[box-shadow,opacity] duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:scale-[0.98] motion-reduce:active:scale-100"
            [attr.aria-busy]="loading() ? true : null"
            [attr.aria-disabled]="inert() ? true : null"
            (click)="press($event)"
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
                <span>{{ texts.label }}</span>
            }
        </button>
    `,
})
export class GoogleButtonComponent {
    readonly loading = input(false);
    readonly blocked = input(false);
    readonly pressed = output();
    // Con un formulario es su botón de envío: Intro en un campo vale lo mismo que pulsarlo.
    readonly form = input<string | null>(null);

    protected readonly texts = GOOGLE_BUTTON_TEXTS;
    protected readonly inert = computed(() => this.loading() || this.blocked());

    protected press(event: Event): void {
        if (this.inert()) {
            event.preventDefault();
        } else if (this.form() === null) {
            this.pressed.emit();
        }
    }
}
