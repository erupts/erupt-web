import {loadHighlight} from './highlight.util';

describe('loadHighlight', () => {
    it('knows the common languages and the added ones, and loads once', async () => {
        const hljs = await loadHighlight();
        for (const lang of ['java', 'sql', 'ts', 'html', 'groovy', 'properties', 'dockerfile', 'nginx', 'powershell', 'scala', 'dart']) {
            expect(hljs.getLanguage(lang)).toBeTruthy();
        }
        expect(await loadHighlight()).toBe(hljs);
    });
});
