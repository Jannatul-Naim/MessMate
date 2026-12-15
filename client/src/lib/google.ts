interface GoogleId {
  initialize(config: {
    client_id: string;
    callback: (res: { credential: string }) => void;
    use_fedcm_for_prompt?: boolean;
  }): void;
  renderButton(el: HTMLElement, options: Record<string, unknown>): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let loading: Promise<GoogleId> | null = null;

/** Loads Google Identity Services only on the sign-in page, keeping the rest of the app light. */
export function loadGoogleIdentity(): Promise<GoogleId> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () =>
      window.google?.accounts?.id
        ? resolve(window.google.accounts.id)
        : reject(new Error('Google sign-in failed to load'));
    script.onerror = () => {
      loading = null;
      reject(new Error('Could not reach Google. Check your connection.'));
    };
    document.head.appendChild(script);
  });
  return loading;
}
