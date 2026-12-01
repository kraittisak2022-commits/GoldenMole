import {
  apiRoute,
  getDriveServerConfig,
  isMockDriveMode,
  jsonResponse,
  LAND_DRIVE_ROOT_NAME,
  readConnectedGoogleStatus,
} from '../_lib/landDriveServer.js';

export const GET = apiRoute(async () => {
  if (isMockDriveMode()) {
    return jsonResponse({
      mode: 'mock',
      connected: true,
      email: 'mock-drive@goldenmole.local',
      connectedAt: new Date().toISOString(),
      rootFolder: LAND_DRIVE_ROOT_NAME,
      missingEnv: [],
    });
  }

  const cfg = getDriveServerConfig();
  if (!cfg.configured) {
    return jsonResponse({
      mode: 'unconfigured',
      connected: false,
      email: null,
      connectedAt: null,
      rootFolder: LAND_DRIVE_ROOT_NAME,
      missingEnv: cfg.missing,
    });
  }

  const status = await readConnectedGoogleStatus();
  return jsonResponse({
    mode: 'server',
    connected: status.connected,
    email: status.email,
    connectedAt: status.connectedAt,
    rootFolder: LAND_DRIVE_ROOT_NAME,
    missingEnv: [],
  });
});
