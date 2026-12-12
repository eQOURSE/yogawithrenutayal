import { parseCliArgs } from './cli-args';

describe('PowerShell-safe CLI arguments (FR-110)', () => {
  const options = {
    script: 'staff:bootstrap',
    required: ['phone', 'email', 'name'],
    usage: 'Usage: staff:bootstrap --phone <E.164> --email <email> --name <name>',
  };

  it('parses --key value pairs (FR-110)', () => {
    expect(
      parseCliArgs(['--phone', '+919876543210', '--email', 'owner@example.test', '--name', 'Owner'], options),
    ).toEqual({
      phone: '+919876543210',
      email: 'owner@example.test',
      name: 'Owner',
    });
  });

  it('reports the PowerShell separator hint for bare values without echoing them (FR-110)', () => {
    const phone = '+919876543210';
    const email = 'owner@example.test';
    expect(() => parseCliArgs([phone, email, 'Owner'], options)).toThrow(
      "Flags were not received. In PowerShell, quote the separator: npm run staff:bootstrap '--' --phone ... (or run it through cmd /c).",
    );
    try {
      parseCliArgs([phone, email, 'Owner'], options);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).not.toContain(phone);
      expect(message).not.toContain(email);
    }
  });

  it('names an unknown flag without echoing its value (FR-110)', () => {
    const email = 'owner@example.test';
    expect(() => parseCliArgs(['--unknown', email], options)).toThrow(/Unknown flag --unknown/);
    try {
      parseCliArgs(['--unknown', email], options);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).not.toContain(email);
    }
  });

  it('names a missing required flag without echoing supplied values (FR-110)', () => {
    const phone = '+919876543210';
    expect(() => parseCliArgs(['--phone', phone], options)).toThrow(/Missing required flag --email/);
    try {
      parseCliArgs(['--phone', phone], options);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).not.toContain(phone);
    }
  });
});
