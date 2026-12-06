import { Component } from "@angular/core";
import { RouterOutlet } from "@angular/router";
import { ToastHostComponent } from "@app/shared/toast/toast-host.component";

@Component({
    selector: "zx-root",
    imports: [RouterOutlet, ToastHostComponent],
    template: `
        <router-outlet />
        <zx-toast-host />
    `,
})
export class AppComponent {}
