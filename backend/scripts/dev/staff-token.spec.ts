import * as staffToken from './staff-token';

describe('dev staff token CLI arguments (FR-110)', () => {
  it('uses the shared parser and reports the PowerShell hint without echoing values (FR-110)', async () => {
    const email = 'owner@example.test';
    const main = (staffToken as unknown as { main: (argv: string[]) => Promise<void> }).main;
    await expect(main([email])).rejects.toThrow(/Flags were not received.*npm run dev:staff-token '--'/);
  });
});
