/**
 * Triggers real Google Identity Services OAuth 2.0 token popup.
 * Requires VITE_GOOGLE_CLIENT_ID configured in frontend environment.
 */
export function requestGoogleOAuthToken(): Promise<string> {
  return new Promise((resolve, reject) => {
    const clientId = (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID;
    if (!clientId) {
      reject(
        new Error(
          "Google Sign-In is not configured yet (missing VITE_GOOGLE_CLIENT_ID). Please sign in with email or configure your Google OAuth Client ID."
        )
      );
      return;
    }

    const gsi = (window as any).google?.accounts?.oauth2;
    if (!gsi) {
      reject(new Error("Google Identity Services SDK is still loading. Please try again."));
      return;
    }

    const tokenClient = gsi.initTokenClient({
      client_id: clientId,
      scope: "openid email profile",
      callback: (resp: any) => {
        if (resp?.error) {
          reject(new Error(resp.error_description || resp.error));
          return;
        }
        if (resp?.access_token) {
          resolve(resp.access_token);
        } else {
          reject(new Error("No access token returned by Google."));
        }
      },
    });
    tokenClient.requestAccessToken({ prompt: "select_account" });
  });
}
