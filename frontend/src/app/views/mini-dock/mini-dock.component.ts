import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, HostListener, NgZone, OnDestroy, ViewChild, inject, output, signal } from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { DockScene } from './mini-dock.scene';
import { DOCK_QUALITY, DockGraphicsSettings, DockQuality } from './mini-dock.rendering';

@Component({
  selector: 'app-mini-dock',
  imports: [CdkTrapFocus],
  templateUrl: './mini-dock.component.html',
  styleUrl: './mini-dock.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MiniDockComponent implements AfterViewInit, OnDestroy {
  @ViewChild('viewport', { static: true }) private viewport!: ElementRef<HTMLDivElement>;
  readonly closed = output<void>();
  readonly stage = signal(0);
  readonly busy = signal(false);
  readonly loaded = signal(0);
  readonly error = signal(false);
  readonly loading = signal(true);
  readonly leaving = signal(false);
  private readonly initialGraphics = this.readGraphicsSettings();
  readonly quality = signal<DockQuality>(this.initialGraphics.quality);
  readonly shadows = signal(this.initialGraphics.shadows);
  readonly qualityProfiles = DOCK_QUALITY;
  private readonly zone = inject(NgZone);
  private scene?: DockScene;
  private destroyed = false;
  private closeTimer?: ReturnType<typeof setTimeout>;
  private startupTimer?: ReturnType<typeof setTimeout>;
  private revealTimer?: ReturnType<typeof setTimeout>;
  private readonly previousOverflow = document.body.style.overflow;
  readonly steps = ['Posicionar e calçar', 'Acionar a niveladora', 'Carregar caminhão', 'Despachar'];

  ngAfterViewInit(): void {
    document.body.style.overflow = 'hidden';
    // Let the loading screen paint before constructing the meshes and renderer.
    this.zone.runOutsideAngular(() => {
      this.startupTimer = setTimeout(() => void this.initializeScene(), 80);
    });
  }

  private async initializeScene(): Promise<void> {
    if (this.destroyed || this.leaving()) return;
    const startedAt = performance.now();
    try {
      this.scene = new DockScene(this.viewport.nativeElement, (target) => {
        this.zone.run(() => {
          if (target === 'ramp' && this.stage() === 1) void this.advance();
        });
      }, () => this.showSceneError(), { quality: this.quality(), shadows: this.shadows() });
      await this.scene.prepare();
      if (this.destroyed || this.leaving() || this.error()) return;
      // Shaders, logo and the first shadow pass are ready before fading in.
      this.revealTimer = setTimeout(() => {
        if (!this.destroyed && !this.leaving() && !this.error()) this.zone.run(() => this.loading.set(false));
      }, Math.max(0, 450 - (performance.now() - startedAt)));
    } catch {
      this.showSceneError();
    }
  }

  private showSceneError(): void {
    if (this.destroyed) return;
    this.zone.run(() => {
      this.error.set(true);
      this.loading.set(false);
      this.busy.set(false);
      this.scene?.dispose();
    });
  }

  private readGraphicsSettings(): DockGraphicsSettings {
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const limitedDevice = (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) || (memory !== undefined && memory <= 4);
    const quality = limitedDevice ? 'low' : 'balanced';
    try {
      const saved = JSON.parse(localStorage.getItem('mini-dock-graphics') ?? 'null');
      if (saved && ['low', 'balanced', 'high'].includes(saved.quality) && typeof saved.shadows === 'boolean') return saved;
    } catch { /* Storage can be unavailable in private or restricted browsers. */ }
    return { quality, shadows: DOCK_QUALITY[quality].shadows };
  }

  changeQuality(event: Event): void {
    const quality = (event.target as HTMLSelectElement).value;
    if (quality !== 'low' && quality !== 'balanced' && quality !== 'high') return;
    this.quality.set(quality);
    this.shadows.set(DOCK_QUALITY[quality].shadows);
    this.applyGraphics();
  }

  changeShadows(event: Event): void {
    this.shadows.set((event.target as HTMLInputElement).checked);
    this.applyGraphics();
  }

  private applyGraphics(): void {
    const settings = { quality: this.quality(), shadows: this.shadows() };
    this.zone.runOutsideAngular(() => this.scene?.setGraphics(settings));
    try { localStorage.setItem('mini-dock-graphics', JSON.stringify(settings)); } catch { /* Keep the selection for this session. */ }
  }

  async advance(): Promise<void> {
    if (this.loading() || this.busy() || this.leaving() || this.error() || !this.scene || this.stage() >= this.steps.length) return;
    this.busy.set(true);
    const stage = this.stage();
    await this.scene.perform(stage, count => this.zone.run(() => this.loaded.set(count)));
    if (this.destroyed || this.error()) return;
    this.stage.set(stage + 1);
    this.busy.set(false);
  }

  reset(): void {
    if (this.loading() || this.busy() || this.leaving() || this.error()) return;
    this.scene?.reset();
    this.stage.set(0);
    this.loaded.set(0);
  }

  selectStage(stage: number): void {
    if (this.loading() || this.busy() || this.leaving() || this.error() || stage > this.stage() || stage < 0 || stage >= this.steps.length) return;
    this.scene?.prepareStage(stage);
    this.stage.set(stage);
    this.loaded.set(stage >= 3 ? 3 : 0);
  }

  resetCamera(): void { this.scene?.resetCamera(); }
  @HostListener('document:keydown.escape', ['$event']) close(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (this.leaving()) return;
    this.leaving.set(true);
    if (this.startupTimer) clearTimeout(this.startupTimer);
    if (this.revealTimer) clearTimeout(this.revealTimer);
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300;
    this.closeTimer = setTimeout(() => this.closed.emit(), delay);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.closeTimer) clearTimeout(this.closeTimer);
    if (this.startupTimer) clearTimeout(this.startupTimer);
    if (this.revealTimer) clearTimeout(this.revealTimer);
    this.scene?.dispose();
    document.body.style.overflow = this.previousOverflow;
  }
}
