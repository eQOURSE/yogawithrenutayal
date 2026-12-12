import * as bootstrapModule from './staff-bootstrap';

jest.mock('firebase-admin/app', () => ({
  cert: jest.fn(),
  getApps: jest.fn(() => []),
  initializeApp: jest.fn(),
}));
jest.mock('firebase-admin/auth', () => ({ getAuth: jest.fn() }));

describe('staff bootstrap ordering (FR-110)', () => {
  it('reports the PowerShell hint for bare arguments (FR-110)', async () => {
    const phone = '+911234567890';
    const email = 'owner@example.test';
    await expect(bootstrapModule.bootstrapStaff([phone, email, 'Owner'])).rejects.toThrow(
      /Flags were not received.*npm run staff:bootstrap '--'/,
    );
  });

  it('checks Mongo for an existing owner before making any Firebase call', async () => {
    const auth = {
      getUserByEmail: jest.fn(),
      getUserByPhoneNumber: jest.fn(),
      createUser: jest.fn(),
      updateUser: jest.fn(),
    };
    const accounts = {
      countDocuments: jest.fn().mockResolvedValue(1),
      findOne: jest.fn(),
      updateOne: jest.fn(),
    };
    const bootstrap = (
      bootstrapModule as unknown as {
        bootstrapStaffWithDeps: (input: unknown, deps: unknown) => Promise<string>;
      }
    ).bootstrapStaffWithDeps;
    await expect(
      bootstrap(
        { phone: '+911234567890', email: 'owner@example.test', name: 'Owner' },
        { auth: auth as never, accounts: accounts as never },
      ),
    ).rejects.toThrow('A Super Admin already exists');
    expect(auth.getUserByEmail).not.toHaveBeenCalled();
    expect(auth.getUserByPhoneNumber).not.toHaveBeenCalled();
    expect(auth.createUser).not.toHaveBeenCalled();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
});
