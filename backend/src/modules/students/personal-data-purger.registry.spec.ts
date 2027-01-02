import { PersonalDataPurgerRegistry } from './personal-data-purger.registry';

describe('PersonalDataPurgerRegistry (FR-011)', () => {
  it('registers purgers and rejects duplicate names', () => {
    const registry = new PersonalDataPurgerRegistry();
    const purger = { name: 'students', purge: jest.fn() };
    registry.register(purger);
    expect(registry.all()).toEqual([purger]);
    expect(() => registry.register(purger)).toThrow('already registered');
  });
});
