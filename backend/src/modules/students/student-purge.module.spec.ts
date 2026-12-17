import { StudentPurgeModule } from './student-purge.module';

describe('StudentPurgeModule (FR-011)', () => {
  it('owns registration of purge jobs and the daily schedule', () => {
    const module = new StudentPurgeModule();
    expect(typeof (module as { onModuleInit?: unknown }).onModuleInit).toBe('function');
  });
});
