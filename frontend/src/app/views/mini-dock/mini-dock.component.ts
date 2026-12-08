import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, HostListener, NgZone, OnDestroy, ViewChild, inject, output, signal } from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { DockScene } from './mini-dock.scene';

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
  private readonly zone = inject(NgZone);
  private scene?: DockScene;
  private destroyed = false;
  private closeTimer?: ReturnType<typeof setTimeout>;
  private startupTimer?: ReturnType<typeof setTimeout>;
  private revealTimer?: ReturnType<typeof setTimeout>;
  private readonly previousOverflow = document.body.style.overflow;
  readonly steps = ['Posicionar e calçar', 'Acionar a niveladora', 'Carregar o caminhão'];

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
      }, () => this.showSceneError());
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

  async advance(): Promise<void> {
    if (this.loading() || this.busy() || this.leaving() || this.error() || !this.scene || this.stage() >= 3) return;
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
    if (this.loading() || this.busy() || this.leaving() || this.error() || stage > this.stage() || stage < 0 || stage > 2) return;
    this.scene?.prepareStage(stage);
    this.stage.set(stage);
    this.loaded.set(0);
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
