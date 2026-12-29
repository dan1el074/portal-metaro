import { Component, computed, input, linkedSignal, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { DatePickerComponent } from '@coreui/angular-pro';
import { Field } from '../../../../app/interface/checklist.interface';

@Component({
  selector: 'app-checklist-field',
  imports: [FormsModule, NgTemplateOutlet, DatePickerComponent],
  templateUrl: './checklist-field.component.html',
  styleUrl: './checklist-field.component.scss',
})
export class ChecklistFieldComponent {
  field = input.required<Field>();
  value = model('');
  disabled = input(false);
  protected readonly datePart = linkedSignal(() => this.value().slice(0, 10));
  protected readonly timePart = linkedSignal(() => this.value().slice(11, 16));
  protected readonly calendarDate = computed(() => {
    const day = this.datePart();
    const date = day ? new Date(`${day}T00:00:00`) : null;
    return date && Number.isFinite(date.getTime()) ? date : null;
  });
  protected readonly calendarPopperOptions = { strategy: 'fixed' as const };

  protected setCalendarDate(date: Date | null): void {
    const valid = date && Number.isFinite(date.getTime());
    this.datePart.set(
      valid
        ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
        : '',
    );
    this.updateDateValue();
  }

  protected setCalendarTime(time: string): void {
    this.timePart.set(time);
    this.updateDateValue();
  }

  private updateDateValue(): void {
    const day = this.datePart();
    const time = this.timePart();
    this.value.set(this.field().type === 'date' ? day : day && time ? `${day}T${time}` : '');
  }

  updateValue(value: unknown): void {
    this.value.set(value == null ? '' : String(value));
  }
}
