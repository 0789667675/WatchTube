// Public compile-time compatibility for retained UI components. These names
// are not read from deployment env or exposed by the Next runtime.
interface ImportMetaEnv {
  readonly DEV?: boolean;
  readonly PROD?: boolean;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_ENABLE_AI_ASSISTANT?: string;
  readonly VITE_FOUNDER_PORTAL_PATH?: string;
  readonly VITE_ADMIN_PORTAL_PATH?: string;
  readonly VITE_MODERATOR_PORTAL_PATH?: string;
}
interface ImportMeta { readonly env: ImportMetaEnv; }
