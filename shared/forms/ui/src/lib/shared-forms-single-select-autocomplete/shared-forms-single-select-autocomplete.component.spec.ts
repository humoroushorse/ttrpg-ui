import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ReactiveFormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of, delay } from 'rxjs';
import { SharedFormsSingleSelectAutocompleteComponent } from './shared-forms-single-select-autocomplete.component';

describe('SharedFormsSingleSelectAutocompleteComponent', () => {
  let component: SharedFormsSingleSelectAutocompleteComponent;
  let fixture: ComponentFixture<SharedFormsSingleSelectAutocompleteComponent>;

  const mockOptions = [
    { id: '1', name: 'Option 1' },
    { id: '2', name: 'Option 2' },
    { id: '3', name: 'Option 3' },
  ];

  const mockSearchFn = (query: string) => {
    const filtered = mockOptions.filter((opt) => opt.name.toLowerCase().includes(query.toLowerCase()));
    return of(filtered).pipe(delay(100));
  };

  // the search waits out its debounce: fake time, not real
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SharedFormsSingleSelectAutocompleteComponent, ReactiveFormsModule, NoopAnimationsModule],
    }).compileComponents();

    fixture = TestBed.createComponent(SharedFormsSingleSelectAutocompleteComponent);
    component = fixture.componentInstance;
    // searchFn is required: the component reads it on the first change detection. Tests that search set
    // their own before that
    fixture.componentRef.setInput('searchFn', mockSearchFn);
  });

  /** the search starts on the field's first focus, then each value waits out the debounce (500 ms) */
  const type = (value: string) => {
    const input = (fixture.nativeElement as HTMLElement).querySelector('input') as HTMLInputElement;
    input.dispatchEvent(new FocusEvent('focus'));
    TestBed.tick();
    component.searchControl.setValue(value);
    // past the debounce and the mock search's own 100 ms
    vi.advanceTimersByTime(700);
    TestBed.tick();
  };

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should initialize with empty value', () => {
    expect(component.value).toBeNull();
    expect(component.displayValue()).toBe('');
  });

  it('should call searchFn when user types', () => {
    const searchSpy = vi.fn().mockReturnValue(of(mockOptions));
    fixture.componentRef.setInput('searchFn', searchSpy);
    fixture.detectChanges();

    type('test');
    expect(searchSpy).toHaveBeenCalledWith('test', 0);
  });

  it('should filter options based on search query', () => {
    fixture.componentRef.setInput('searchFn', mockSearchFn);
    fixture.componentRef.setInput('valueAccessorFn', 'id');
    fixture.componentRef.setInput('viewValueAccessorFn', 'name');
    fixture.detectChanges();

    type('Option 1');
    const options = component.results() as typeof mockOptions;
    expect(options.length).toBe(1);
    expect(options[0].name).toBe('Option 1');
  });

  it('should set loading state during search', () => {
    fixture.componentRef.setInput('searchFn', mockSearchFn);
    fixture.detectChanges();

    expect(component.loading()).toBe(false);

    type('test');
    expect(component.loading()).toBe(false);
  });

  it('should respect minSearchLength', () => {
    const searchSpy = vi.fn().mockReturnValue(of(mockOptions));
    fixture.componentRef.setInput('searchFn', searchSpy);
    fixture.componentRef.setInput('minSearchLength', 3);
    fixture.detectChanges();

    type('ab');
    expect(searchSpy).not.toHaveBeenCalled();
  });

  it('should call searchFn when minSearchLength is met', () => {
    const searchSpy = vi.fn().mockReturnValue(of(mockOptions));
    fixture.componentRef.setInput('searchFn', searchSpy);
    fixture.componentRef.setInput('minSearchLength', 3);
    fixture.detectChanges();

    type('abc');
    expect(searchSpy).toHaveBeenCalledWith('abc', 0);
  });

  it('should emit selectionChange when option is selected', () => {
    const selectionChangeSpy = vi.fn();
    component.selectionChange.subscribe(selectionChangeSpy);

    const mockEvent = {
      option: { value: mockOptions[0] },
    } as any;

    component.onOptionSelected(mockEvent);

    expect(selectionChangeSpy).toHaveBeenCalledWith(mockOptions[0]);
  });

  it('should update displayValue when option is selected', () => {
    fixture.componentRef.setInput('viewValueAccessorFn', 'name');
    fixture.detectChanges();

    const mockEvent = {
      option: { value: mockOptions[0] },
    } as any;

    component.onOptionSelected(mockEvent);

    expect(component.displayValue()).toBe('Option 1');
  });

  it('should clear selection', () => {
    fixture.componentRef.setInput('viewValueAccessorFn', 'name');
    fixture.detectChanges();

    component.writeValue(mockOptions[0]);
    expect(component.displayValue()).toBe('Option 1');

    component.clearSelection();

    expect(component.displayValue()).toBe('');
    expect(component.searchControl.value).toBe('');
  });

  it('should handle disabled state', () => {
    component.disabled = true;
    expect(component.searchControl.disabled).toBe(true);

    component.disabled = false;
    expect(component.searchControl.disabled).toBe(false);
  });

  it('should use valueAccessorFn to get option value', () => {
    fixture.componentRef.setInput('valueAccessorFn', 'id');
    fixture.detectChanges();

    const value = component.getValueFn(mockOptions[0]);
    expect(value).toBe('1');
  });

  it('should use viewValueAccessorFn to get display value', () => {
    fixture.componentRef.setInput('viewValueAccessorFn', 'name');
    fixture.detectChanges();

    const displayValue = component.getViewValueFn(mockOptions[0]);
    expect(displayValue).toBe('Option 1');
  });

  it('should handle error in searchFn gracefully', () => {
    const errorSearchFn = () => {
      throw new Error('Search failed');
    };
    fixture.componentRef.setInput('searchFn', errorSearchFn);
    fixture.detectChanges();

    type('test');
    expect(component.results()).toEqual([]);
  });

  it('should implement ControlValueAccessor', () => {
    const onChangeSpy = vi.fn();
    const onTouchedSpy = vi.fn();

    component.registerOnChange(onChangeSpy);
    component.registerOnTouched(onTouchedSpy);

    component.onChange();
    component.onTouched();

    expect(onChangeSpy).toHaveBeenCalled();
    expect(onTouchedSpy).toHaveBeenCalled();
  });

  it('should write value correctly', () => {
    fixture.componentRef.setInput('viewValueAccessorFn', 'name');
    fixture.detectChanges();

    component.writeValue(mockOptions[0]);
    expect(component.displayValue()).toBe('Option 1');

    component.writeValue(null);
    expect(component.displayValue()).toBe('');
  });
});
