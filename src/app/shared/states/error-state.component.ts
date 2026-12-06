import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { ApiError, describeApiError, type ApiErrorCode } from "@app/core/api";
import { ButtonComponent } from "../button/button.component";
import { SHARED_TEXTS } from "../texts";

interface ErrorStateText {
    icon: string;
    title: string;
}

export const ERROR_STATE_TEXTS: Partial<Record<ApiErrorCode, ErrorStateText>> & { default: ErrorStateText } = {
    network_error: { icon: "cloud_off", title: "No hay conexión" },
    forbidden: { icon: "lock", title: "No tienes acceso" },
    not_found: { icon: "search_off", title: "No encontramos lo que buscas" },
    too_many_requests: { icon: "schedule", title: "Demasiadas solicitudes" },
    default: { icon: "error", title: "No pudimos cargar la información" },
};

const WITHOUT_RETRY: readonly ApiErrorCode[] = ["forbidden", "not_found"];

@Component({
    selector: "zx-error-state",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent],
    host: { "[class]": "classes()" },
    template: `
        <span
            class="flex h-12 w-12 items-center justify-center rounded-full bg-error-container text-on-error-container"
            aria-hidden="true"
        >
            <span class="material-symbols-outlined text-title-lg">{{ iconName() }}</span>
        </span>
        <div class="flex flex-col gap-gutter-xs">
            <h2 class="font-title text-title-lg text-on-surface">{{ heading() }}</h2>
            <p class="text-body-md text-on-surface-variant">{{ text() }}</p>
        </div>
        <ng-content />
        @if (canRetry()) {
            <button zxButton type="button" variant="secondary" (click)="retry.emit()">{{ shared.retry }}</button>
        }
    `,
})
export class ErrorStateComponent {
    protected readonly shared = SHARED_TEXTS;
    readonly error = input<unknown>();
    readonly title = input<string>();
    readonly message = input<string>();
    readonly icon = input<string>();
    readonly retryable = input<boolean>();
    readonly compact = input(false);

    readonly retry = output();

    private readonly code = computed<ApiErrorCode | null>(() => {
        const error = this.error();
        return error instanceof ApiError ? error.code : null;
    });
    private readonly preset = computed(() => {
        const code = this.code();
        return (code ? ERROR_STATE_TEXTS[code] : undefined) ?? ERROR_STATE_TEXTS.default;
    });

    protected readonly classes = computed(
        () =>
            "zx-content-in mx-auto flex w-full max-w-sm flex-col items-center gap-gutter-md text-center " +
            (this.compact() ? "p-gutter-md" : "bg-surface border border-outline-variant rounded p-gutter-xl"),
    );
    protected readonly iconName = computed(() => this.icon() ?? this.preset().icon);
    protected readonly heading = computed(() => this.title() ?? this.preset().title);
    protected readonly text = computed(() => this.message() ?? describeApiError(this.error()));
    protected readonly canRetry = computed(() => {
        const code = this.code();
        return this.retryable() ?? !(code && WITHOUT_RETRY.includes(code));
    });
}
