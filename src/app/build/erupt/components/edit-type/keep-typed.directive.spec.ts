import {Component, NgModule} from "@angular/core";
import {ComponentFixture, TestBed} from "@angular/core/testing";
import {FormsModule} from "@angular/forms";
import {NzInputNumberComponent, NzInputNumberModule} from "ng-zorro-antd/input-number";
import {By} from "@angular/platform-browser";
import {KeepTypedDirective} from "./keep-typed.directive";
import {numberRefusal, refusedNumber} from "../../util/number-limit";
import {EditType} from "../../model/erupt.enum";

@Component({
    standalone: false,
    template: `<nz-input-number eruptKeepTyped [(ngModel)]="value" [nzMin]="1" [nzMax]="99" [nzPrecision]="precision"
                                [nzFormatter]="formatter" [nzParser]="parser"></nz-input-number>`
})
class HostComponent {
    value: any = null;
    precision: number = null;
    formatter: any = null;
    parser: any = null;
}

@NgModule({imports: [FormsModule, NzInputNumberModule], declarations: [HostComponent, KeepTypedDirective]})
class HostModule {
}

describe("KeepTypedDirective", () => {

    let fixture: ComponentFixture<HostComponent>;

    function type(text: string): { model: any, shown: string } {
        const input: HTMLInputElement = fixture.nativeElement.querySelector("input");
        input.value = text;
        input.dispatchEvent(new Event("input"));
        const typed = fixture.componentInstance.value;
        // what the box does on blur
        (box() as any).fixValue();
        fixture.detectChanges();
        expect(fixture.componentInstance.value).toBe(typed);
        return {model: typed, shown: input.value};
    }

    const box = (): NzInputNumberComponent => fixture.debugElement.query(By.directive(NzInputNumberComponent)).componentInstance;

    async function start(host: Partial<HostComponent> = {}) {
        fixture = TestBed.createComponent(HostComponent);
        Object.assign(fixture.componentInstance, host);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    }

    beforeEach(() => TestBed.configureTestingModule({imports: [HostModule]}));

    it("keeps a number out of range, while typing and after", async () => {
        await start();
        expect(type("120")).toEqual({model: 120, shown: "120"});
        expect(type("-5")).toEqual({model: -5, shown: "-5"});
        expect(type("50")).toEqual({model: 50, shown: "50"});
        expect(type("")).toEqual({model: null, shown: ""});
    });

    it("keeps extra decimals, and pads the missing ones", async () => {
        await start({precision: 2});
        expect(type("1.239")).toEqual({model: 1.239, shown: "1.239"});
        expect(type("1.5")).toEqual({model: 1.5, shown: "1.50"});
    });

    it("leaves a stored number alone", async () => {
        await start({value: 120.555, precision: 2});
        (box() as any).fixValue();
        expect(fixture.componentInstance.value).toBe(120.555);
    });

    it("gives a number, not text, with a thousands separator", async () => {
        await start({precision: 2, formatter: (v: any) => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ","), parser: (v: string) => v.replace(/,/g, "")});
        expect(type("12,345")).toEqual({model: 12345, shown: "12,345"});
    });

    it("stops the arrows at the limits", async () => {
        await start({value: 98.5});
        const step = (up: boolean) => (box() as any).step({shiftKey: false}, up, "keyboard");
        step(true);
        expect(fixture.componentInstance.value).toBe(99);
        type("120");
        step(true);
        expect(fixture.componentInstance.value).toBe(120);
        step(false);
        expect(fixture.componentInstance.value).toBe(99);
    });
});

describe("number limits", () => {

    const edit = (value: any, type: any = {}, more: any = {}): any => ({
        type: EditType.NUMBER, title: "n", show: true, $value: value, ...more,
        numberType: {min: -2147483647, max: 2147483647, precision: -1, ...type}
    });
    const build = (...edits: any[]): any => ({eruptModel: {eruptFieldModels: edits.map((e, i) => ({fieldName: "f" + i, eruptFieldJson: {edit: e}}))}});

    it("names the limits that were declared", () => {
        expect(numberRefusal(edit(120, {min: 1, max: 99}))).toEqual({key: "edit_type.number_range", args: [1, 99]});
        expect(numberRefusal(edit(-1, {min: 0}))).toEqual({key: "edit_type.number_min", args: [0]});
        expect(numberRefusal(edit(120, {max: 99}))).toEqual({key: "edit_type.number_max", args: [99]});
        expect(numberRefusal(edit(1.5, {precision: 0}))).toEqual({key: "edit_type.number_integer", args: []});
        expect(numberRefusal(edit(1.239, {precision: 2}))).toEqual({key: "edit_type.number_precision", args: [2]});
    });

    it("sets no limit where none was declared, short of what a number holds exactly", () => {
        expect(numberRefusal(edit(3000000000))).toBeNull();
        expect(numberRefusal(edit(-3000000000, {max: 99}))).toBeNull();
        expect(numberRefusal(edit(3000000000, {min: 0}))).toBeNull();
        expect(numberRefusal(edit(12345678901234567890, {min: 0}))).toEqual({key: "edit_type.number_max", args: [Number.MAX_SAFE_INTEGER]});
    });

    it("lets through what fits, no value, and the stored value", () => {
        expect(numberRefusal(edit(99, {min: 1, max: 99, precision: 2}))).toBeNull();
        expect(numberRefusal(edit(null, {min: 1}))).toBeNull();
        expect(numberRefusal(edit(120, {max: 99}, {$stored: 120}))).toBeNull();
        expect(numberRefusal(edit(0, {min: 1}, {$stored: null}))).not.toBeNull();
    });

    it("finds a number in the rows of a sub-table, and none in a hidden field", () => {
        const table = {type: EditType.TAB_TABLE_ADD, title: "t", show: true, $tempValue: [{build: build(edit(1))}, {build: build(edit(120, {max: 99}))}]};
        expect(refusedNumber(build(edit(1), table))).toMatchObject({row: 2, field: {fieldName: "f1"}});
        expect(refusedNumber(build(edit(120, {max: 99}, {show: false})))).toBeNull();
    });
});
