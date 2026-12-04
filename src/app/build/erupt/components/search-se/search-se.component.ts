import {Component, Input, OnInit} from '@angular/core';
import {EruptFieldModel} from "../../model/erupt-field.model";

@Component({
    standalone: false,
    selector: 'erupt-search-se',
    templateUrl: './search-se.component.html',
    styleUrls: ['./search-se.component.less']
})
export class SearchSeComponent implements OnInit {

    @Input() field: EruptFieldModel;

    // the condition holds a value and narrows the query
    @Input() active: boolean = false;

    constructor() {
    }

    ngOnInit(): void {
    }

}
