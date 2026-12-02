import {Component, EventEmitter, OnDestroy, OnInit, Output, ViewChild} from "@angular/core";
import {TableComponent} from "../table/table.component";
import {ActivatedRoute} from "@angular/router";
import {Subscription} from "rxjs";
import {SettingsService} from "@delon/theme";

@Component({
    standalone: false,
    selector: "erupt-table-view",
    templateUrl: "./table-view.component.html",
    styleUrls: ["./table-view.component.less"]
})
export class TableViewComponent implements OnInit, OnDestroy {

    constructor(public route: ActivatedRoute,
                public settingSrv: SettingsService) {
    }

    private router$: Subscription;

    @ViewChild(TableComponent) table: TableComponent;

    // the sheet view may hold rows not saved yet
    canLeave(): boolean | Promise<boolean> {
        return this.table?.canLeave() ?? true;
    }

    public eruptName: string;

    // the route of a sheet menu: the model opens as an editable sheet whatever views it declares
    public sheet: boolean = false;

    ngOnInit() {
        this.sheet = !!this.route.snapshot.data["sheet"];
        this.router$ = this.route.params.subscribe(params => {
            this.eruptName = params["name"];
        });
    }

    ngOnDestroy(): void {
        this.router$?.unsubscribe();
    }

}

