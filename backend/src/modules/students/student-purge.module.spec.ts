import { StudentPurgeModule } from './student-purge.module';
import { studentPurgeDefinition, studentPurgeDueDefinition } from './student-purge.jobs';

describe('StudentPurgeModule (FR-011)', () => {
  it('owns registration of purge jobs and the daily schedule', () => {
    const registry = { register: jest.fn() };
    const scheduler = { register: jest.fn() };
    const purgeJob = { definition: studentPurgeDefinition };
    const purgeDueJob = { definition: studentPurgeDueDefinition };
    const module = new StudentPurgeModule(
      registry as never,
      scheduler as never,
      purgeJob as never,
      purgeDueJob as never,
    );
    module.onModuleInit();
    expect(registry.register).toHaveBeenNthCalledWith(1, purgeJob);
    expect(registry.register).toHaveBeenNthCalledWith(2, purgeDueJob);
    expect(scheduler.register).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'student.purge-due', hour: 3, minute: 0 }),
    );
  });
});
