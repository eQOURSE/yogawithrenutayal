import { z } from "zod";

function isLoopbackHttp(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isHttpsOrLoopbackHttp(value: string): boolean {
  return isHttpsUrl(value) || isLoopbackHttp(value);
}

const secureUrl = z
  .string()
  .url()
  .refine(isHttpsOrLoopbackHttp, "Must be HTTPS or loopback HTTP");
const loopbackHttpUrl = z
  .string()
  .url()
  .refine(isLoopbackHttp, "Must be a loopback URL");

export const appConfigSchema = z
  .object({
    apiBaseUrl: secureUrl,
    firebase: z.object({
      apiKey: z.string().min(1),
      authDomain: z.string().min(1),
      projectId: z.string().min(1),
      appId: z.string().min(1),
    }),
    firebaseAuthEmulatorUrl: loopbackHttpUrl.optional(),
    mode: z.enum(["development", "test", "production"]),
  })
  .superRefine((config, ctx) => {
    if (config.mode === "production" && config.firebaseAuthEmulatorUrl) {
      ctx.addIssue({
        code: "custom",
        path: ["firebaseAuthEmulatorUrl"],
        message: "must be absent in production",
      });
    }
    if (config.mode === "production" && !isHttpsUrl(config.apiBaseUrl)) {
      ctx.addIssue({
        code: "custom",
        path: ["apiBaseUrl"],
        message: "must use HTTPS in production",
      });
    }
  });

export type AppConfig = z.infer<typeof appConfigSchema>;

export type ConfigResult =
  | { readonly ok: true; readonly config: AppConfig }
  | { readonly ok: false; readonly invalidVariableNames: readonly string[] };

const PATH_TO_ENV_NAME: Readonly<Record<string, string>> = {
  apiBaseUrl: "VITE_API_BASE_URL",
  "firebase.apiKey": "VITE_FIREBASE_API_KEY",
  "firebase.authDomain": "VITE_FIREBASE_AUTH_DOMAIN",
  "firebase.projectId": "VITE_FIREBASE_PROJECT_ID",
  "firebase.appId": "VITE_FIREBASE_APP_ID",
  firebaseAuthEmulatorUrl: "VITE_FIREBASE_AUTH_EMULATOR_URL",
};

export function loadAppConfig(
  rawEnv: Readonly<Record<string, string | undefined>>,
  mode: AppConfig["mode"],
): ConfigResult {
  const candidate = {
    apiBaseUrl: rawEnv.VITE_API_BASE_URL?.trim() || "",
    firebase: {
      apiKey: rawEnv.VITE_FIREBASE_API_KEY?.trim() || "",
      authDomain: rawEnv.VITE_FIREBASE_AUTH_DOMAIN?.trim() || "",
      projectId: rawEnv.VITE_FIREBASE_PROJECT_ID?.trim() || "",
      appId: rawEnv.VITE_FIREBASE_APP_ID?.trim() || "",
    },
    firebaseAuthEmulatorUrl:
      rawEnv.VITE_FIREBASE_AUTH_EMULATOR_URL?.trim() || undefined,
    mode,
  };

  const parsed = appConfigSchema.safeParse(candidate);
  if (parsed.success) {
    return { ok: true, config: parsed.data };
  }

  const names = new Set<string>();
  for (const issue of parsed.error.issues) {
    const key = issue.path.join(".");
    names.add(PATH_TO_ENV_NAME[key] ?? "APP_CONFIG");
  }
  return {
    ok: false,
    invalidVariableNames: Array.from(names),
  };
}
