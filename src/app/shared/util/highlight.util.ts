let loading: Promise<any> | null = null;

/**
 * highlight.js with its common languages (java, sql, js, python, yaml…) plus the ones an erupt / Spring
 * project also meets. Loaded once on first use; the full package would carry ~190 languages (1 MB).
 */
export function loadHighlight(): Promise<any> {
    return loading ??= Promise.all([
        import('highlight.js/lib/common'),
        import('highlight.js/lib/languages/groovy'),
        import('highlight.js/lib/languages/properties'),
        import('highlight.js/lib/languages/dockerfile'),
        import('highlight.js/lib/languages/nginx'),
        import('highlight.js/lib/languages/powershell'),
        import('highlight.js/lib/languages/scala'),
        import('highlight.js/lib/languages/dart')
    ]).then(([common, groovy, properties, dockerfile, nginx, powershell, scala, dart]) => {
        const hljs = common.default;
        Object.entries({groovy, properties, dockerfile, nginx, powershell, scala, dart})
            .forEach(([name, lang]) => hljs.registerLanguage(name, lang.default));
        return hljs;
    });
}
