/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN: string;
  readonly VITE_FIREBASE_DATABASE_URL: string;
  readonly VITE_FIREBASE_PROJECT_ID: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID: string;
  readonly VITE_FIREBASE_APP_ID: string;
  readonly VITE_FIREBASE_MEASUREMENT_ID: string;
  readonly VITE_USE_EMULATORS: string;
  /** Frontend-only flag. "true" forces the local demo adapter even when Firebase keys exist. */
  readonly VITE_DEMO_MODE?: string;
  /** Legends Hangout media Worker (Cloudflare R2). When set, live uploads go there instead of Firebase Storage. */
  readonly VITE_MEDIA_API_URL?: string;
  /** Legends Hangout push Worker (workers/push). Without it, notifications only arrive while the app is running. */
  readonly VITE_PUSH_API_URL?: string;
  /** Optional TURN relay for calls between networks that block direct connections. Comma-separated URLs. */
  readonly VITE_TURN_URLS?: string;
  readonly VITE_TURN_USERNAME?: string;
  readonly VITE_TURN_CREDENTIAL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
