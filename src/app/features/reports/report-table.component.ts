import { ChangeDetectionStrategy, Component, input } from "@angular/core";

export interface TableColumn {
    label: string;
    align?: "left" | "right";
    muted?: boolean;
}

let nextId = 0;

@Component({
    selector: "zx-report-table",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex min-w-0 flex-col", "[class]": "roomy() ? 'gap-gutter-lg' : 'gap-gutter-md'" },
    template: `
        @if (sub()) {
            <h3 class="m-0 font-title text-title-md text-on-surface" [id]="titleId">{{ caption() }}</h3>
        } @else {
            <h2 class="m-0 font-headline text-title-lg text-on-surface" [id]="titleId">{{ caption() }}</h2>
        }
        <ng-content />
        <div class="overflow-x-auto">
            <table class="w-full border-collapse text-left" [attr.aria-labelledby]="titleId">
                <thead>
                    <tr class="border-b border-outline-variant">
                        @for (column of columns(); track column.label) {
                            <th
                                scope="col"
                                class="py-gutter-xs pr-gutter-sm font-label text-label-sm font-medium text-on-surface-variant last:pr-0"
                                [class.text-right]="column.align === 'right'"
                            >
                                {{ column.label }}
                            </th>
                        }
                    </tr>
                </thead>
                <tbody class="divide-y divide-outline-variant font-body text-body-md">
                    @for (row of rows(); track $index) {
                        <tr>
                            @for (cell of row; track $index; let first = $first) {
                                @if (first) {
                                    <th scope="row" class="py-gutter-xs pr-gutter-sm font-normal text-on-surface">
                                        <span class="block min-w-28 [overflow-wrap:anywhere]">{{ cell }}</span>
                                    </th>
                                } @else {
                                    <td
                                        class="whitespace-nowrap py-gutter-xs pr-gutter-sm tabular-nums last:pr-0"
                                        [class]="
                                            columns()[$index]?.muted
                                                ? 'text-on-surface-variant'
                                                : columns()[$index]?.align === 'right'
                                                  ? 'text-right font-mono text-on-surface'
                                                  : 'text-on-surface'
                                        "
                                    >
                                        {{ cell }}
                                    </td>
                                }
                            }
                        </tr>
                    }
                </tbody>
            </table>
        </div>
    `,
})
export class ReportTableComponent {
    readonly caption = input.required<string>();
    readonly columns = input.required<readonly TableColumn[]>();
    readonly rows = input.required<readonly (readonly string[])[]>();
    // Título de tercer nivel cuando la tabla vive dentro de una tarjeta que ya tiene el suyo.
    readonly sub = input(false);
    readonly roomy = input(false);

    protected readonly titleId = `zx-report-table-${String(nextId++)}`;
}
