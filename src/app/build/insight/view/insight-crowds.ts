import {InsightCrowd, InsightRights} from "../model/insight.model";

/**
 * Where the people behind a number are looked at: the page. A made-up answer has nobody, there it is null.
 */
export abstract class InsightCrowds {

    abstract editable: InsightRights;

    abstract see(crowd: InsightCrowd): void;

    // the page of one of them is opened: going back finds this one as it was
    abstract leave(crowd: InsightCrowd, user: string): void;

    // a cohort more, or another name
    abstract refresh(): void;

}
