import {
  initializeApp,
  getApps,
  getApp,
  cert,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

function normalizeKey(value: string): string {
  return value.replace(/\\n/g, '\n');
}

function resolveServiceAccount(): ServiceAccount | null {
  const inline = process.env['FIREBASE_SERVICE_ACCOUNT']?.trim();
  if (inline) {
    const parsed = JSON.parse(inline) as Record<string, unknown>;
    if (!parsed.client_email || !parsed.private_key || !parsed.project_id) {
      throw new Error(
        'FIREBASE_SERVICE_ACCOUNT must include client_email, private_key, and project_id.',
      );
    }
    return {
      ...(parsed as unknown as ServiceAccount),
      private_key: normalizeKey(parsed.private_key as string),
    } as ServiceAccount;
  }

  const path = process.env['FIREBASE_SERVICE_ACCOUNT_PATH']?.trim();
  if (path) {
    if (!fs.existsSync(path)) throw new Error(`FIREBASE_SERVICE_ACCOUNT_PATH not found: ${path}`);
    const parsed = JSON.parse(fs.readFileSync(path, 'utf-8')) as Record<string, unknown>;
    if (!parsed.client_email || !parsed.private_key || !parsed.project_id) {
      throw new Error('Service account JSON is missing required fields.');
    }
    return {
      ...(parsed as unknown as ServiceAccount),
      private_key: normalizeKey(parsed.private_key as string),
    } as ServiceAccount;
  }

  return null;
}

const projectId =
  process.env['FIREBASE_PROJECT_ID'] ||
  process.env['VITE_FIREBASE_PROJECT_ID'] ||
  firebaseConfig.projectId;

const serviceAccount = resolveServiceAccount();

const adminApp: App = getApps().length
  ? getApp()
  : initializeApp(
      serviceAccount
        ? { credential: cert(serviceAccount), projectId }
        : { projectId },
    );

export const adminAuth = getAuth(adminApp);