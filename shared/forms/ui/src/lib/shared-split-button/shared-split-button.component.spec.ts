import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SharedSplitButtonComponent } from './shared-split-button.component';

describe('SharedSplitButtonComponent', () => {
  let fixture: ComponentFixture<SharedSplitButtonComponent>;
  let element: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SharedSplitButtonComponent] }).compileComponents();
    fixture = TestBed.createComponent(SharedSplitButtonComponent);
    fixture.componentRef.setInput('label', 'Roll damage (One-handed)');
    element = fixture.nativeElement as HTMLElement;
  });

  it('is one button without groups, and its click acts', async () => {
    let activated = 0;
    fixture.componentInstance.activated.subscribe(() => activated++);
    await fixture.whenStable();
    const buttons = element.querySelectorAll('button');
    expect(buttons.length).toBe(1);
    buttons[0].click();
    expect(activated).toBe(1);
  });

  it('opens a menu whose pick changes the choice, without acting', async () => {
    fixture.componentRef.setInput('groups', [
      {
        id: 'grip',
        label: 'Grip',
        options: [
          { value: 'one_handed', label: 'One-handed' },
          { value: 'two_handed', label: 'Two-handed' },
        ],
      },
    ]);
    fixture.componentRef.setInput('picks', { grip: 'one_handed' });
    fixture.componentRef.setInput('menuLabel', 'Choose the grip');
    let activated = 0;
    const picks: { group: string; value: string }[] = [];
    fixture.componentInstance.activated.subscribe(() => activated++);
    fixture.componentInstance.picked.subscribe((pick) => picks.push(pick));
    await fixture.whenStable();

    const arrow = element.querySelector('[aria-label="Choose the grip"]') as HTMLButtonElement;
    arrow.click();
    await fixture.whenStable();
    const items = [...document.querySelectorAll('[role="menuitemradio"]')] as HTMLButtonElement[];
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    items[1].click();
    expect(picks).toEqual([{ group: 'grip', value: 'two_handed' }]);
    expect(activated).toBe(0);
  });
});
