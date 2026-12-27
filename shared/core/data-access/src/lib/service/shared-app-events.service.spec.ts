import { TestBed } from '@angular/core/testing';
import { SharedAppEvents } from './shared-app-events.service';

describe('SharedAppEvents', () => {
  it('tells every subscriber of that type', () => {
    const events = TestBed.inject(SharedAppEvents);
    let heard = 0;
    events.on('session.ended').subscribe(() => heard++);
    events.on('session.ended').subscribe(() => heard++);
    events.publish({ type: 'session.ended' });
    expect(heard).toBe(2);
  });

  it('tells nobody who subscribed after', () => {
    const events = TestBed.inject(SharedAppEvents);
    events.publish({ type: 'session.ended' });
    let heard = 0;
    events.on('session.ended').subscribe(() => heard++);
    expect(heard).toBe(0);
  });
});
