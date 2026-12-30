import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { deviceAuthorization } from "better-auth/plugins/device-authorization";
import { twoFactor } from "better-auth/plugins/two-factor";
import { username } from "better-auth/plugins/username";

export const auth = betterAuth({
  appName: "muse",
  database: drizzleAdapter({}, { provider: "sqlite" }),
  emailAndPassword: { enabled: true },
  user: {
    additionalFields: {
      avatarData: {
        type: "string",
        required: false,
        input: false,
        fieldName: "avatar_data",
      },
      avatarVersion: {
        type: "number",
        required: false,
        defaultValue: 0,
        input: false,
        fieldName: "avatar_version",
      },
      avatarHash: {
        type: "string",
        required: false,
        input: false,
        fieldName: "avatar_hash",
      },
    },
  },
  rateLimit: {
    enabled: true,
    storage: "database",
  },
  plugins: [
    passkey({
      rpID: "localhost",
      rpName: "muse",
      origin: "http://localhost:5173",
      registration: { requireSession: false },
    }),
    twoFactor({
      issuer: "muse",
      allowPasswordless: true,
    }),
    username({
      minUsernameLength: 3,
      maxUsernameLength: 24,
      usernameValidator: (value) => /^[A-Za-z0-9_]{3,24}$/.test(value),
      displayUsernameValidator: (value) => /^[A-Za-z0-9_]{3,24}$/.test(value),
    }),
    deviceAuthorization({
      verificationUri: "/device",
    }),
  ],
});
