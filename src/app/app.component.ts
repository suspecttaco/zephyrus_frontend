import { Component } from "@angular/core";
import { RouterOutlet } from "@angular/router";
import { ConnectionBannerComponent } from "@app/shared/connection-banner/connection-banner.component";
import { ToastHostComponent } from "@app/shared/toast/toast-host.component";

@Component({
    selector: "zx-root",
    imports: [ConnectionBannerComponent, RouterOutlet, ToastHostComponent],
    template: `
        <zx-connection-banner />
        <router-outlet />
        <zx-toast-host />
    `,
})
export class AppComponent {}
