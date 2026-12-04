import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ChecklistPreviewService } from './checklist-preview.service';
import { UserService } from './user.service';
import { ChecklistMediaPreviewService } from './checklist-media-preview.service';

describe('Checklist server context and audit normalization', () => {
  let store: ChecklistPreviewService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: UserService, useValue: { getCurrentUser: () => ({ id: 1, name: 'Admin', roles: [{ authority: 'ROLE_ADMIN' }] }) } },
      { provide: ChecklistMediaPreviewService, useValue: {} },
    ] });
    store = TestBed.inject(ChecklistPreviewService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('shows a delegated draft to its current owner instead of its original creator', () => {
    const user = spyOn(TestBed.inject(UserService), 'getCurrentUser');
    const record = { status: 'Rascunho', creatorId: 1, ownerId: 2 } as any;
    user.and.returnValue({ id: 1, roles: [{ authority: 'ROLE_CHECKLIST_OPERATOR' }] } as any);
    expect(store.visible(record)).toBeFalse();
    user.and.returnValue({ id: 2, roles: [{ authority: 'ROLE_CHECKLIST_OPERATOR' }] } as any);
    expect(store.visible(record)).toBeTrue();
    user.and.returnValue({ id: 3, roles: [{ authority: 'ROLE_CHECKLIST_OPERATOR' }] } as any);
    expect(store.visible(record)).toBeFalse();
    user.and.returnValue({ id: 3, roles: [{ authority: 'ROLE_CHECKLIST_ADMIN' }] } as any);
    expect(store.visible(record)).toBeTrue();
    record.ownerId = null;
    user.and.returnValue({ id: 1, roles: [{ authority: 'ROLE_CHECKLIST_OPERATOR' }] } as any);
    expect(store.visible(record)).toBeTrue();
  });

  it('loads configuration without all records and waits for full context when navigating during that request', async () => {
    const configuration = store.load(false, true);
    const fullContext = store.load();
    http.expectNone(request => request.url.endsWith('/records') || request.url.endsWith('/records/flows'));
    const flushConfiguration = () => {
      for (const endpoint of ['/categories', '/equipment', '/templates', '/catalog/ITEM', '/catalog/DEFECT']) {
        http.expectOne(request => request.url.endsWith(endpoint)).flush([]);
      }
    };
    flushConfiguration();
    await configuration;
    await Promise.resolve();
    flushConfiguration();
    http.expectOne(request => request.url.endsWith('/records')).flush({ content: [] });
    http.expectOne(request => request.url.endsWith('/records/flows')).flush([]);
    await fullContext;
  });

  function flushContext(id: string, actions: string[] = [], record: object = {}): void {
    http.expectOne(request => request.url.endsWith('/records/' + id + '/context')).flush({
      record: { id, flowId: id, templateId: 't', status: 'JUSTIFIED', answers: {},
        logs: actions.map((action, index) => ({ id: index + 1, action, details: 'Detalhes do evento ' + action, actor: 'Operador' })),
        ...record },
      flow: { id, plan: [], skipped: {} },
      editable: false, clientNokHistory: false, blocked: false, previousId: null, nextId: null, steps: [],
    });
  }

  it('preserves the memorandum override observation for history-details', async () => {
    const loaded = store.loadRecordContext('1'); flushContext('1', ['FINISHED_WITH_OPEN_MEMORANDOS']);
    const { record } = await loaded;
    expect(record.logs[0].action).toBe('Confirmou a finalização com memorandos não aprovados');
    expect(record.logs[0].displayDetails).toBe('Detalhes do evento FINISHED_WITH_OPEN_MEMORANDOS');
  });

  it('combines creation and serial waiver into one history entry', async () => {
    const loaded = store.loadRecordContext('1');
    const details = 'Administrador do portal confirmou a criação sem número de série.';
    flushContext('1', [], { logs: [
      { id: 1, action: 'CREATED', actor: 'Daniel Vargas', at: '2026-12-03T18:00:00.001Z', details: 'Registro de checklist criado manualmente.' },
      { id: 2, action: 'SERIAL_WAIVED', actor: 'Daniel Vargas', at: '2026-12-03T18:00:00.005Z', details },
    ] });
    const { record } = await loaded;
    expect(record.logs.length).toBe(1);
    expect(record.logs[0].id).toBe('1');
    expect(record.logs[0].actor).toBe('Daniel Vargas');
    expect(record.logs[0].action).toBe('Checklist iniciado');
    expect(record.logs[0].displayDetails).toBe(details);
  });

  it('preserves a standalone serial waiver when there is no creation event to combine', async () => {
    const loaded = store.loadRecordContext('1');
    flushContext('1', ['SERIAL_WAIVED']);
    const { record } = await loaded;
    expect(record.logs.length).toBe(1);
    expect(record.logs[0].action).toBe('Série dispensada pelo administrador');
    expect(record.logs[0].displayDetails).toBe('Detalhes do evento SERIAL_WAIVED');
  });

  it('keeps pending completion events distinct even after the checklist is finished', async () => {
    const loaded = store.loadRecordContext('1');
    flushContext('1', [], { status: 'FINISHED', logs: [
      { id: 1, action: 'FINISHED_INPUT', actor: 'Volmir Barbacovi', details: 'Checklist finalizado com pendências de tratamento de NOK.' },
      { id: 2, action: 'FINISHED', actor: 'Volmir Barbacovi', details: 'Todos os problemas do checklist foram tratados.' },
    ] });
    const { record } = await loaded;
    expect(record.logs.map(log => log.action)).toEqual(['Checklist aguardando tratativa', 'Checklist finalizado']);
    expect(record.logs[0].actor).toBe('Volmir Barbacovi');
    expect(record.logs[0].displayDetails).toBeUndefined();
  });

  it('shows finished when input is completed without pending treatments', async () => {
    const loaded = store.loadRecordContext('1');
    flushContext('1', [], { status: 'FINISHED', logs: [
      { id: 1, action: 'FINISHED_INPUT', actor: 'Operador', details: 'Checklist finalizado.' },
    ] });
    const { record } = await loaded;
    expect(record.logs[0].action).toBe('Checklist finalizado');
  });

  it('shows waiting for treatment when input completion leaves the checklist pending', async () => {
    const loaded = store.loadRecordContext('1');
    flushContext('1', [], { status: 'PENDING', logs: [
      { id: 1, action: 'FINISHED_INPUT', actor: 'Operador', details: 'Checklist finalizado com pendências de tratamento de NOK.' },
    ] });
    const { record } = await loaded;
    expect(record.logs[0].action).toBe('Checklist aguardando tratativa');
  });

  it('normalizes Justificado and human audit messages without discarding details from other modules', async () => {
    const actions = ['CREATED', 'CLAIMED', 'FINISHED', 'PROBLEM_TREATED', 'GENERATED', 'REOPENED', 'DELEGATED', 'TREATMENT_REVERSED', 'CANCELLED', 'SERIAL_PLATE_UPDATED'];
    const loaded = store.loadRecordContext('1'); flushContext('1', actions);
    const { record } = await loaded;
    expect(record.status).toBe('Justificado');
    expect(record.logs.map(log => log.action)).toEqual(['Checklist iniciado', 'Assumiu o preenchimento do checklist', 'Checklist finalizado',
      'Tratou uma não conformidade (NOK)', 'Checklist gerado automaticamente pelo fluxo', 'Checklist reaberto para edição',
      'Delegou o checklist para outro operador', 'Reverteu o tratamento de uma não conformidade', 'Cancelou o fluxo de checklist', 'Dados atualizados pelo PCP']);
    expect(record.logs[9].details).toBe('Detalhes do evento SERIAL_PLATE_UPDATED');
    expect(record.logs[9].displayDetails).toBeUndefined();
    expect(record.logs[0].displayDetails).toBeUndefined();
    expect(store.state().records[0]).toBe(record);
    expect(store.state().flows[0].id).toBe('1');
  });

  it('shows only the previous and new order in PCP relocation messages while preserving the full audit', async () => {
    const loaded = store.loadRecordContext('1');
    const details = 'Atualização por Nº Série/Plaquetas (PCP), série 18918. Pedido: 246 → 244; Cliente: Antigo → Novo; Item: A → B';
    flushContext('1', [], { status: 'IN_PROGRESS',
      logs: [{ id: 1, action: 'SERIAL_PLATE_UPDATED', actor: 'Daniel Vargas', details }],
    });
    const { record } = await loaded;
    expect(record.logs[0].actor).toBe('Daniel Vargas');
    expect(record.logs[0].action).toBe('Pedido atualizado pelo PCP: 246 → 244.');
    expect(record.logs[0].displayDetails).toBeUndefined();
    expect(record.logs[0].details).toBe(details);
  });

  it('identifies the NOK in historical treatment events that stored only its internal ID', async () => {
    const loaded = store.loadRecordContext('1');
    flushContext('1', [], { status: 'PENDING',
      answers: { q: { problems: [{ id: '42', item: 'Mesa', code: 'M1', defect: 'Pintura' }] } },
      logs: [{ id: 1, action: 'PROBLEM_TREATED', details: 'Problema 42 tratado.' }],
    });
    const { record } = await loaded;
    expect(record.logs[0].details).toBe('Não conformidade: Mesa — M1.');
  });

  it('deletes a draft without refreshing the global checklist lists', async () => {
    const loaded = store.loadRecordContext('1'); flushContext('1'); await loaded;
    const deleted = store.deleteDraft('1');
    http.expectOne(request => request.method === 'DELETE' && request.url.endsWith('/records/1')).flush(null);
    await expectAsync(deleted).toBeResolved();
    expect(store.state().records).toEqual([]);
    expect(store.state().flows).toEqual([]);
  });
});
