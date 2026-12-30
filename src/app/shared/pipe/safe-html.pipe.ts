import {Pipe, PipeTransform} from "@angular/core";
import {DomSanitizer} from "@angular/platform-browser";

@Pipe({
    standalone: false,
  name: "safeHtml"
})
export class SafeHtmlPipe implements PipeTransform {

  constructor(private sanitizer: DomSanitizer) {
  }

  transform(url: string) {
    // nothing to show is nothing, not the word "undefined"
    return this.sanitizer.bypassSecurityTrustHtml(url ?? "");
  }

}
