import { expect, it } from "vitest";
import { allowed } from "../lib/identity";
const e = { ADMIN_EMAIL: "me@example.org", ADMIN_GOOGLE_SUB: "123" };
const good = {
  provider: "google",
  email: "ME@example.org",
  verified: true,
  sub: "123",
};
it("requires Google verification, owner and pinned subject", () => {
  expect(allowed(e, good)).toBe(true);
  for (const bad of [
    { provider: "other" },
    { verified: false },
    { email: "other@example.org" },
    { sub: "456" },
  ])
    expect(allowed(e, { ...good, ...bad })).toBe(false);
});
