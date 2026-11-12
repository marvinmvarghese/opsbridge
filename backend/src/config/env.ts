import "dotenv/config";
import { z } from "zod";

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  TELEMETRY_STALE_AFTER_SECONDS: z.coerce.number().int().min(30).max(86_400).default(300),
  MISSING_TELEMETRY_EVALUATION_INTERVAL_SECONDS: z.coerce.number().int().min(30).max(86_400).default(60),
  DATABASE_URL: z
    .url()
    .refine((value) => value.startsWith("postgresql://"), {
      message: "DATABASE_URL must use the postgresql:// scheme.",
    })
    .optional(),
  SHADOW_DATABASE_URL: z
    .url()
    .refine((value) => value.startsWith("postgresql://"), {
      message: "SHADOW_DATABASE_URL must use the postgresql:// scheme.",
    })
    .optional(),
  TEST_DATABASE_URL: z
    .url()
    .refine((value) => value.startsWith("postgresql://"), {
      message: "TEST_DATABASE_URL must use the postgresql:// scheme.",
    })
    .optional(),
  JWT_SECRET: z.string().min(32).optional(),
  CORS_ALLOWED_ORIGINS: z
    .string()
    .default("http://localhost:8080")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter((origin) => origin.length > 0)
    ),
});

export type Environment = z.infer<typeof environmentSchema>;

export function parseEnvironment(values: NodeJS.ProcessEnv): Environment {
  const parsed = environmentSchema.safeParse(values);

  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid environment configuration: ${fields}.`);
  }

  return parsed.data;
}

const configuration = parseEnvironment(process.env);

export const env = {
  nodeEnv: configuration.NODE_ENV,
  port: configuration.PORT,
  telemetryStaleAfterSeconds: configuration.TELEMETRY_STALE_AFTER_SECONDS,
  missingTelemetryEvaluationIntervalSeconds: configuration.MISSING_TELEMETRY_EVALUATION_INTERVAL_SECONDS,
  databaseUrl: configuration.DATABASE_URL,
  shadowDatabaseUrl: configuration.SHADOW_DATABASE_URL,
  testDatabaseUrl: configuration.TEST_DATABASE_URL,
  jwtSecret: configuration.JWT_SECRET,
  corsAllowedOrigins: configuration.CORS_ALLOWED_ORIGINS,
};
