import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import type { Pool } from "pg";

type AuthEmail = {
  to: string;
  subject: string;
  text: string;
  actionUrl: string;
  actionLabel: string;
};

type AuthConfiguration = {
  baseURL: string;
  secret: string;
};

export function createAuth(
  database: Pool,
  sendActionEmail: (message: AuthEmail) => Promise<void>,
  { baseURL, secret }: AuthConfiguration,
) {
  return betterAuth({
    appName: "Ecommerce",
    baseURL,
    secret,
    trustedOrigins: [baseURL],
    database,
    advanced: {
      database: {
        generateId: false,
      },
    },
    user: {
      modelName: "users",
      fields: {
        emailVerified: "email_verified",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    session: {
      modelName: "auth_sessions",
      fields: {
        userId: "user_id",
        expiresAt: "expires_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    account: {
      modelName: "auth_accounts",
      fields: {
        accountId: "account_id",
        providerId: "provider_id",
        userId: "user_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        password: "password_hash",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    verification: {
      modelName: "auth_verifications",
      fields: {
        expiresAt: "expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendActionEmail({
          to: user.email,
          subject: "Restablecé tu contraseña",
          text: "Recibimos una solicitud para cambiar la contraseña de tu cuenta.",
          actionUrl: url,
          actionLabel: "Restablecer contraseña",
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24,
      sendVerificationEmail: async ({ user, url }) => {
        await sendActionEmail({
          to: user.email,
          subject: "Verificá tu correo electrónico",
          text: "Confirmá tu dirección de correo para activar tu cuenta.",
          actionUrl: url,
          actionLabel: "Verificar correo",
        });
      },
      afterEmailVerification: async (user) => {
        await database.query(
          "UPDATE users SET email_verified_at = now() WHERE id = $1",
          [user.id],
        );
      },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: "auth_rate_limits",
      fields: {
        lastRequest: "last_request",
      },
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 60, max: 3 },
        "/send-verification-email": { window: 60, max: 3 },
      },
    },
    plugins: [nextCookies()],
  });
}
