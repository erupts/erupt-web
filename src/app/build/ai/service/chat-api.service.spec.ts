import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {ChatApiService} from './chat-api.service';

describe('ChatApiService', () => {
    it('sends any title whole', async () => {
        TestBed.configureTestingModule({providers: [ChatApiService, provideHttpClient(), provideHttpClientTesting()]});
        const title = '{"a": 1} & b #c + 50%';
        TestBed.inject(ChatApiService).createChat(title).subscribe();
        // the client sends a tick later
        await new Promise(it => setTimeout(it));
        const {request} = TestBed.inject(HttpTestingController).expectOne(it => it.url.endsWith('/create-chat'));
        expect(new URL(request.urlWithParams, 'http://localhost').searchParams.get('title')).toBe(title);
        expect(request.urlWithParams).not.toMatch(/[{"# ]/);
    });
});
