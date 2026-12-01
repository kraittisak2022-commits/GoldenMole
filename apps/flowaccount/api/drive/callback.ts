import {
  adminDb,
  apiRoute,
  exchangeGoogleCode,
  getDriveServerConfig,
  resolvePublicOrigin,
  verifyOAuthState,
} from '../_lib/landDriveServer.js';

export const GET = apiRoute(async (request) => {
  const origin = resolvePublicOrigin(request);
  const redirect = (result: string) =>
    new Response(null, {
      status: 302,
      headers: { Location: `${origin}/land?drive=${encodeURIComponent(result)}` },
    });

  const url = new URL(request.url);
  if (url.searchParams.get('error')) {
    return redirect('denied');
  }

  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';
  const cfg = getDriveServerConfig();
  if (!code || !state || !cfg.configured) {
    return redirect('error');
  }

  const verified = await verifyOAuthState(state, cfg.sessionSecret);
  if (!verified) {
    return redirect('error');
  }

  try {
    const exchanged = await exchangeGoogleCode(request, code);
    const { error } = await adminDb().from('ph_settings').upsert(
      {
        id: 1,
        google_refresh_token: exchanged.refreshToken,
        google_email: exchanged.email,
        connected_at: new Date().toISOString(),
        connected_by: verified.sub,
      },
      { onConflict: 'id' },
    );
    if (error) {
      console.error('Failed saving Google refresh token to ph_settings:', error.message);
      return redirect('error');
    }
    return redirect('connected');
  } catch (err) {
    console.error('Drive callback failed:', err);
    return redirect('error');
  }
});
