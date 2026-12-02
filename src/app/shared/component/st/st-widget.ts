import {Directive, inject, Injectable, Input, OnInit, ViewContainerRef} from "@angular/core";
import type {STColumn, STData} from "./st.interfaces";

// the components a `widget` column can draw its cells with, by name
@Injectable({providedIn: "root"})
export class STWidgetRegistry {
    private widgets: Record<string, any> = {};

    register(type: string, widget: any): void {
        this.widgets[type] = widget;
    }

    has(type: string): boolean {
        return Object.prototype.hasOwnProperty.call(this.widgets, type);
    }

    get(type: string): any {
        return this.widgets[type];
    }
}

// draws the widget of a cell and hands it its inputs
@Directive({
    selector: "[st-widget-host]"
})
export class STWidgetHostDirective implements OnInit {
    private readonly registry = inject(STWidgetRegistry);
    private readonly viewContainerRef = inject(ViewContainerRef);

    @Input() record!: STData;
    @Input() column!: STColumn;

    ngOnInit(): void {
        const widget = this.column.widget!;
        this.viewContainerRef.clear();
        const componentRef = this.viewContainerRef.createComponent(this.registry.get(widget.type));
        const {record, column} = this;
        const data: Record<string, any> = widget.params ? widget.params({record, column}) : {record};
        Object.keys(data).forEach(key => (componentRef.instance as any)[key] = data[key]);
    }
}
