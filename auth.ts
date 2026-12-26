import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { config } from "./lib/env";
import { allowed } from "./lib/identity";
import { headers } from "next/headers";
const instance = NextAuth(() => {
  const e = config();
  return {
    trustHost: true,
    secret: e?.AUTH_SECRET,
    providers: e
      ? [
          Google({
            clientId: e.AUTH_GOOGLE_ID,
            clientSecret: e.AUTH_GOOGLE_SECRET,
            authorization: { params: { scope: "openid email profile" } },
          }),
        ]
      : [],
    useSecureCookies: e?.APP_ORIGIN.startsWith("https:") ?? true,
    logger: { error() {}, warn() {}, debug() {} },
    pages: { signIn: "/login", error: "/login" },
    session: { strategy: "jwt", maxAge: 28800 },
    callbacks: {
      signIn({ account, profile }) {
        return (
          !!e &&
          allowed(e, {
            provider: account?.provider,
            verified: profile?.email_verified,
            email: profile?.email,
            sub: profile?.sub,
          })
        );
      },
      jwt({ token, account, profile }) {
        if (account) {
          token.provider = account.provider;
          token.verified = profile?.email_verified;
          token.sub = profile?.sub ?? undefined;
          token.email = profile?.email;
        }
        return e && allowed(e, token) ? token : null;
      },
      session({ session, token }) {
        session.user.id = token.sub!;
        session.user.email = token.email!;
        return session;
      },
      redirect({ url }) {
        return e && url.startsWith(e.APP_ORIGIN + "/login")
          ? url
          : (e?.APP_ORIGIN ?? "") + "/dashboard";
      },
    },
  };
});
export const handlers = instance.handlers;
export async function owner() {
  const e = config();
  if (!e || (await headers()).get("host") !== new URL(e.APP_ORIGIN).host)
    return null;
  const session = await instance.auth();
  return session?.user?.id &&
    session.user.email?.toLowerCase() === e.ADMIN_EMAIL.toLowerCase()
    ? { e, user: session.user }
    : null;
}
