import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { username } from "better-auth/plugins";

export const auth = betterAuth({
  database: drizzleAdapter({}, { provider: "sqlite" }),
  emailAndPassword: { enabled: true },
  plugins: [
    username({
      minUsernameLength: 3,
      maxUsernameLength: 24,
      usernameValidator: (value) => /^[A-Za-z0-9_]{3,24}$/.test(value),
      displayUsernameValidator: (value) => /^[A-Za-z0-9_]{3,24}$/.test(value),
    }),
  ],
});
