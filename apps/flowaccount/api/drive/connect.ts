import {
  apiRoute,
  buildGoogleConsentUrl,
  getDriveServerConfig,
  jsonResponse,
  requireFlowAccountAdmin,
  signOAuthState,
} from '../_lib/landDriveServer.js';

export const POST = apiRoute(async (request) => {
  const admin = await requireFlowAccountAdmin(request, { superAdmin: true });
  const cfg = getDriveServerConfig();
  const state = await signOAuthState(admin.id, cfg.sessionSecret);
  const url = buildGoogleConsentUrl(request, state);
  return jsonResponse({ url });
});
