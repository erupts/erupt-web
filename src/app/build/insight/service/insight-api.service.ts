import {HttpContext} from "@angular/common/http";
import {QUIET} from "@core";
import {Injectable} from "@angular/core";
import {_HttpClient} from "@delon/theme";
import {map, tap} from "rxjs/operators";
import {R} from "@shared/model/api.model";
import {ZONE} from "../view/insight-rules";
import {RestPath} from "../../erupt/model/erupt.enum";
import {InsightCatalog, InsightConversions, InsightLayers, InsightPerson, InsightPick, InsightQuery, InsightReason, InsightRights, InsightRule, InsightSaved, InsightType, JourneyPeople, JourneyTimeline, PersonOpinion, PortraitCard} from "../model/insight.model";

const BASE = RestPath.erupt + "/insight";

// the backend writes a number with decimals as text: these are the ones of an analysis, its names stay what they are
const NUMBERS = ["value", "values", "overall", "spans", "average", "quartiles", "goals", "days", "times", "lift", "low", "high", "p"];

export const counted = (it: any, key?: string): any => Array.isArray(it) ? it.map(item => counted(item, key)) : it && typeof it === "object" ? Object.fromEntries(Object.entries(it).map(([name, item]) => [name, counted(item, name)]))
    : typeof it === "string" && NUMBERS.includes(key) ? Number(it) : it;

// whoever asks says itself when it fails
const SELF_TOLD = {observe: "body" as const, context: new HttpContext().set(QUIET, true)};

@Injectable()
export class InsightApiService {

    constructor(private _http: _HttpClient) {
    }

    // days of events one analysis may read, its range and the days around it together
    maxDays() {
        return this._http.get<R<number>>(BASE + "/max-days");
    }

    // the event sources with the behaviors and properties to choose from
    catalog() {
        return this._http.get<R<InsightCatalog[]>>(BASE + "/catalog").pipe(tap(({data}) => data.forEach(source => source.cohorts.forEach(it => it.rule.conditions ??= []))));
    }

    // answers with what the type of the query asks for
    query(query: InsightQuery) {
        return this._http.post<R<any>>(BASE + "/query", query).pipe(map(res => ({...res, data: counted(res.data)})));
    }

    // a funnel by when its first step was done
    conversions(query: InsightQuery) {
        return this._http.post<R<InsightConversions>>(BASE + "/conversions", query, null, SELF_TOLD);
    }

    // why a query found nobody
    why(query: InsightQuery) {
        return this._http.post<R<InsightReason>>(BASE + "/why", query, null, SELF_TOLD);
    }

    // who the people behind a number of an answer are
    people(query: InsightQuery, pick: InsightPick) {
        return this._http.post<R<JourneyPeople>>(BASE + "/people", {query, pick});
    }

    // what one of them did
    peopleTimeline(query: InsightQuery, user: string) {
        return this._http.post<R<JourneyTimeline>>(BASE + "/people/timeline", {query, user});
    }

    // keeps them as a cohort, a list that stays as it is; answers with how many they are
    peopleCohort(query: InsightQuery, pick: InsightPick, name: string) {
        return this._http.post<R<number>>(BASE + "/people/cohort", {query, pick, name});
    }

    // who meets a rule
    cohortPeople(rule: InsightRule) {
        return this._http.post<R<JourneyPeople>>(BASE + "/cohort/people", rule);
    }

    // one person: what is known of them and what they did lately
    person(source: number, user: string) {
        return this._http.post<R<InsightPerson>>(BASE + "/user", {source, user, zone: ZONE});
    }

    // skip: behaviors already seen, the newest
    personTimeline(source: number, user: string, skip: number) {
        return this._http.post<R<JourneyTimeline>>(BASE + "/user/timeline", {source, user, zone: ZONE, skip});
    }

    // asks the language model
    personOpinion(source: number, user: string) {
        return this._http.post<R<PersonOpinion>>(BASE + "/user/opinion", {source, user, zone: ZONE}, null, SELF_TOLD);
    }

    // how many people meet the rule today, of all there are
    cohortCount(rule: InsightRule) {
        return this._http.post<R<{ users: number, all: number }>>(BASE + "/cohort/count", rule);
    }

    // people in each layer today, then those in none
    tagCount(layers: InsightLayers) {
        return this._http.post<R<number[]>>(BASE + "/tag/count", layers);
    }

    // the people who meet the rule beside everyone, a card for each attribute (by code) and tag (by id)
    portrait(rule: InsightRule, properties: string[], tags: number[]) {
        return this._http.post<R<{ cards: PortraitCard[] }>>(BASE + "/portrait", {rule, properties, tags});
    }

    // the common texts of a property, of the user table or the events
    values(source: number, property: string, ofUser: boolean) {
        return this._http.get<R<string[]>>(BASE + "/values", {source, property, ofUser}, SELF_TOLD);
    }

    // what this user may keep, and whether they may set up event sources and language models
    editable() {
        return this._http.get<R<InsightRights>>(BASE + "/editable");
    }

    rename(tag: boolean, id: number, name: string) {
        return this._http.post<R<void>>(BASE + "/kept/rename", {tag, id, name});
    }

    recount(tag: boolean, id: number) {
        return this._http.post<R<number>>(BASE + "/kept/recount", {tag, id});
    }

    remove(tag: boolean, id: number) {
        return this._http.post<R<void>>(BASE + "/kept/delete", {tag, id});
    }

    // the analyses kept of a type, newest first
    saved(type: InsightType) {
        return this._http.get<R<InsightSaved[]>>(BASE + "/saved", {type});
    }

    // id: the one to overwrite, null for a new one; days: the last ones, null for those of the query; answers with its id
    save(id: number, name: string, days: number, query: InsightQuery, setup: InsightSaved["setup"]) {
        return this._http.post<R<number>>(BASE + "/saved", {id, name, days, query, setup});
    }

    renameSaved(id: number, name: string) {
        return this._http.post<R<void>>(BASE + "/saved/rename", {id, name});
    }

    removeSaved(id: number) {
        return this._http.post<R<void>>(BASE + "/saved/delete", {id});
    }

    // id: the one to overwrite, null for a new one; autoTime: HH:mm of its daily update, null for none; answers with its id
    saveCohort(id: number, name: string, autoTime: string, rule: InsightRule) {
        return this._http.post<R<number>>(BASE + "/cohort", {id, name, autoTime, rule});
    }

    saveTag(id: number, name: string, autoTime: string, rule: InsightLayers) {
        return this._http.post<R<number>>(BASE + "/tag", {id, name, autoTime, rule});
    }

}
