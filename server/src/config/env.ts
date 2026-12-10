import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  jwtSecret: process.env.JWT_SECRET ?? 'resqflow-hackathon-dev-secret-key-2026',
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  dbProvider: (process.env.DB_PROVIDER ?? 'sqlite') as 'sqlite' | 'supabase',
  sqliteDbPath: process.env.SQLITE_DB_PATH ?? path.resolve(__dirname, '../../data/resqflow.db'),
  supabaseUrl: process.env.SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  llmProvider: (process.env.LLM_PROVIDER ?? 'demo') as 'demo' | 'openai' | 'gemini',
  openaiApiKey: process.env.OPENAI_API_KEY ?? '',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  weatherProvider: (process.env.WEATHER_PROVIDER ?? 'demo') as 'demo' | 'open-meteo',
  routingProvider: (process.env.ROUTING_PROVIDER ?? 'demo') as 'demo' | 'osrm',
  gpsProvider: (process.env.GPS_PROVIDER ?? 'demo') as 'demo' | 'traccar',
  notificationProvider: (process.env.NOTIFICATION_PROVIDER ?? 'demo') as 'demo' | 'twilio',
};
