import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Renderer2,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonDirective, FormControlDirective, PopoverDirective } from '@coreui/angular';

@Component({
  selector: 'app-schedule-color-picker',
  imports: [FormsModule, ButtonDirective, FormControlDirective, PopoverDirective],
  templateUrl: './schedule-color-picker.component.html',
  styleUrl: './schedule-color-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleColorPickerComponent {
  private static nextId = 0;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly renderer = inject(Renderer2);
  readonly color = input('#7953bd');
  readonly disabled = input(false);
  readonly compact = input(false);
  readonly label = input('Escolher cor');
  readonly colorChange = output<string>();
  protected readonly panelId = `schedule-color-panel-${++ScheduleColorPickerComponent.nextId}`;
  protected readonly open = signal(false);
  protected readonly hex = signal('#7953bd');
  protected readonly hue = signal(265);
  protected readonly saturation = signal(45);
  protected readonly lightness = signal(53);
  protected readonly valid = computed(() => /^#[0-9a-f]{6}$/i.test(this.hex()));
  protected readonly baseHue = computed(() => `hsl(${this.hue()} 100% 50%)`);
  protected readonly palette = [
    '#7953bd',
    '#4f46e5',
    '#2563eb',
    '#0284c7',
    '#0891b2',
    '#059669',
    '#65a30d',
    '#ca8a04',
    '#d97706',
    '#ea580c',
    '#dc2626',
    '#db2777',
    '#9333ea',
    '#475569',
    '#0f172a',
    '#94a3b8',
  ];

  constructor() {
    effect(onCleanup => {
      if (!this.open()) return;
      if (this.disabled()) {
        this.open.set(false);
        return;
      }
      onCleanup(
        this.renderer.listen('document', 'pointerdown', (event: PointerEvent) => {
          const target = event.target as Node;
          const panel = this.host.ownerDocument.getElementById(this.panelId);
          if (!this.host.contains(target) && !panel?.contains(target)) this.open.set(false);
        }),
      );
    });
  }

  protected toggle(): void {
    if (this.disabled()) return;
    if (!this.open()) this.select(this.color());
    this.open.update(value => !value);
  }

  protected select(value: string): void {
    this.hex.set(value);
    if (!/^#[0-9a-f]{6}$/i.test(value)) return;
    const [r, g, b] = [1, 3, 5].map(index => parseInt(value.slice(index, index + 2), 16) / 255);
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      delta = max - min;
    const lightness = (max + min) / 2;
    let hue = 0;
    if (delta) hue = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
    this.hue.set((hue * 60 + 360) % 360);
    this.saturation.set(delta ? (delta / (1 - Math.abs(2 * lightness - 1))) * 100 : 0);
    this.lightness.set(lightness * 100);
  }

  protected adjust(channel: 'hue' | 'saturation' | 'lightness', event: Event): void {
    this[channel].set(Number((event.target as HTMLInputElement).value));
    const h = this.hue() / 30,
      s = this.saturation() / 100,
      l = this.lightness() / 100;
    const a = s * Math.min(l, 1 - l);
    const rgb = [0, 8, 4].map(offset => {
      const k = (offset + h) % 12;
      return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255)
        .toString(16)
        .padStart(2, '0');
    });
    this.hex.set('#' + rgb.join(''));
  }

  protected apply(): void {
    if (!this.valid() || this.disabled()) return;
    this.colorChange.emit(this.hex().toLowerCase());
    this.open.set(false);
  }
}
