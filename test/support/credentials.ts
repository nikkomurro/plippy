/** What the fake Discord accepts from the app. */
export const CREDENTIALS = { clientId: '111222333', clientSecret: 'fake-client-secret' };

/** Takes the place of .dev.vars, so tests never touch real credentials. */
export const SECRETS = {
  DISCORD_CLIENT_ID: CREDENTIALS.clientId,
  DISCORD_CLIENT_SECRET: CREDENTIALS.clientSecret,
  DATA_KEY: btoa('test'.repeat(8)),
};
