import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import type { BlockState } from "@app/shared";
import { ErrorStateComponent, SkeletonComponent } from "@app/shared";
import { reportErrorText } from "./reports-presenters";

// Marco de carga de un reporte: esqueleto, error propio con «Reintentar» y, con datos, el contenido proyectado.
@Component({
    selector: "zx-report-block",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ErrorStateComponent, SkeletonComponent],
    host: { class: "block", "[attr.aria-busy]": "state().status === 'loading' ? 'true' : null" },
    template: `
        @if (state().status === "error") {
            <zx-error-state
                [compact]="true"
                [error]="state().error"
                [title]="errorText()?.title"
                [message]="errorText()?.message"
                [retryable]="errorText()?.retryable"
                (retry)="retry.emit()"
            />
        } @else if (state().data !== null) {
            <div class="zx-content-in flex flex-col gap-gutter-lg">
                <ng-content />
            </div>
        } @else {
            <zx-skeleton kind="card" [rows]="3" />
        }
    `,
})
export class ReportBlockComponent {
    readonly state = input.required<BlockState<unknown>>();
    readonly retry = output();

    protected readonly errorText = computed(() => reportErrorText(this.state().error));
}
