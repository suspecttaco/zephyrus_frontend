import { ChangeDetectionStrategy, Component } from "@angular/core";

// La fila de la rejilla crece de cero al alto del contenido; el hijo único es lo que se recorta mientras tanto.
@Component({
    selector: "zx-reveal",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "zx-reveal" },
    template: "<div><ng-content /></div>",
})
export class RevealComponent {}
