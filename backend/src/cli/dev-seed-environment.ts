export function isDevSeedEnvironment(appEnv: string | undefined) {
  return appEnv === 'dev' || appEnv === 'test';
}
