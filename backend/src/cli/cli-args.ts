export interface CliArgsOptions {
  script: string;
  required: string[];
  usage: string;
  booleanFlags?: string[];
  optional?: string[];
  hintFlag?: string;
}

export type ParsedCliArgs = Record<string, string | boolean>;

function failure(message: string, usage: string): never {
  throw new Error(`${message}\n${usage}`);
}

export function parseCliArgs(argv: string[], options: CliArgsOptions): ParsedCliArgs {
  if (argv.length > 0 && !argv.some((arg) => arg.startsWith('--'))) {
    const hintFlag = options.hintFlag ?? 'phone';
    failure(
      `Flags were not received. In PowerShell, quote the separator: npm run ${options.script} '--' --${hintFlag} ... (or run it through cmd /c).`,
      options.usage,
    );
  }

  const values: ParsedCliArgs = {};
  const booleanFlags = new Set(options.booleanFlags ?? []);
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key?.startsWith('--')) failure('Expected arguments in --flag value form.', options.usage);
    const name = key.slice(2);
    if (
      !name ||
      (!options.required.includes(name) && !options.optional?.includes(name) && !booleanFlags.has(name))
    )
      failure(`Unknown flag --${name || 'unknown'}.`, options.usage);
    const next = argv[index + 1];
    if (booleanFlags.has(name) && (!next || next.startsWith('--'))) {
      values[name] = true;
      continue;
    }
    if (!next || next.startsWith('--')) failure(`Missing value for flag --${name}.`, options.usage);
    values[name] = next;
    index += 1;
  }

  for (const required of options.required) {
    if (typeof values[required] !== 'string' || values[required].length === 0)
      failure(`Missing required flag --${required}.`, options.usage);
  }
  return values;
}
