import { ChangeDetectionStrategy, Component, input } from "@angular/core";

export interface TableColumn {
    label: string;
    align?: "left" | "right";
}

@Component({
    selector: "zx-report-table",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block min-w-0 overflow-x-auto" },
    template: `
        <table class="w-full border-collapse text-left text-body-md text-on-surface">
            <caption class="pb-gutter-sm text-left font-label text-label-lg text-on-surface">
                {{
                    caption()
                }}
            </caption>
            <thead>
                <tr class="border-b border-outline-variant font-label text-label-md text-on-surface-variant">
                    @for (column of columns(); track column.label) {
                        <th
                            scope="col"
                            class="py-gutter-xs pr-gutter-sm font-medium"
                            [class.text-right]="column.align === 'right'"
                        >
                            {{ column.label }}
                        </th>
                    }
                </tr>
            </thead>
            <tbody>
                @for (row of rows(); track $index) {
                    <tr class="border-b border-outline-variant last:border-b-0">
                        @for (cell of row; track $index; let first = $first) {
                            @if (first) {
                                <th scope="row" class="py-gutter-xs pr-gutter-sm font-normal [overflow-wrap:anywhere]">
                                    {{ cell }}
                                </th>
                            } @else {
                                <td
                                    class="py-gutter-xs pr-gutter-sm tabular-nums"
                                    [class.text-right]="columns()[$index]?.align === 'right'"
                                >
                                    {{ cell }}
                                </td>
                            }
                        }
                    </tr>
                }
            </tbody>
        </table>
    `,
})
export class ReportTableComponent {
    readonly caption = input.required<string>();
    readonly columns = input.required<readonly TableColumn[]>();
    readonly rows = input.required<readonly (readonly string[])[]>();
}
