import { readFileSync } from 'node:fs';

const metrics = ['statements', 'branches', 'functions', 'lines'] as const;
type Metric = (typeof metrics)[number];
type Counts = Record<Metric, { total: number; covered: number }>;

const summary = JSON.parse(readFileSync('coverage/all/coverage-summary.json', 'utf8')) as Record<
  string,
  Counts
>;
const threshold = 90;

function moduleCoverage(moduleName: string) {
  const files = Object.entries(summary)
    .filter(([file]) => file.replaceAll('\\', '/').includes(`/src/modules/${moduleName}/`))
    .map(([, counts]) => counts);
  if (!files.length) throw new Error(`No coverage data for ${moduleName}`);
  return metrics.map((metric) => {
    const total = files.reduce((sum, file) => sum + file[metric].total, 0);
    const covered = files.reduce((sum, file) => sum + file[metric].covered, 0);
    return { metric, pct: total ? (100 * covered) / total : 100 };
  });
}

for (const name of ['media', 'premieres']) {
  const coverage = moduleCoverage(name);
  process.stdout.write(
    `${name}: ${coverage.map(({ metric, pct }) => `${metric} ${pct.toFixed(2)}%`).join(', ')}\n`,
  );
  if (name === 'premieres' && coverage.some(({ pct }) => pct < threshold)) {
    process.stderr.write(`Premieres must reach ${threshold}% for every coverage metric.\n`);
    process.exitCode = 1;
  }
}
