import { supabase } from "@/integrations/supabase/client";
import type { CloudClient } from "@/lib/day-audio-cloud-core";

export * from "@/lib/day-audio-cloud-core";

export type CloudUser = { id: string; email: string };

type AuthApi = {
  getSession(): Promise<{ data: { session: { user: { id: string; email?: string | null } } | null } }>;
  signInWithOtp(args: { email: string; options?: { shouldCreateUser?: boolean } }): Promise<{ error: { message: string } | null }>;
  verifyOtp(args: { email: string; token: string; type: "email" }): Promise<{ error: { message: string } | null }>;
  signOut(): Promise<{ error: { message: string } | null }>;
  onAuthStateChange(callback: (event: string, session: { user: { id: string; email?: string | null } } | null) => void): { data: { subscription: { unsubscribe(): void } } };
};

/** The shared Supabase client, or null when the project has no Supabase env (the app then works fully offline). */
export function cloudClient(): (CloudClient & { auth: AuthApi }) | null {
  try { return supabase as unknown as CloudClient & { auth: AuthApi }; } catch { return null; }
}

/** Reading a property creates the client lazily and throws when the env is missing, so probe it safely. */
export function isCloudConfigured(): boolean {
  try { return Boolean(cloudClient()?.auth && cloudClient()?.storage); } catch { return false; }
}

const toUser = (session: { user: { id: string; email?: string | null } } | null | undefined): CloudUser | null =>
  session?.user ? { id: session.user.id, email: session.user.email ?? "" } : null;

export async function currentCloudUser(): Promise<CloudUser | null> {
  const client = cloudClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return toUser(data.session);
}

export function onCloudUserChange(callback: (user: CloudUser | null) => void): () => void {
  const client = cloudClient();
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange((_event, session) => callback(toUser(session)));
  return () => data.subscription.unsubscribe();
}

const authError = (message: string) => {
  if (/rate limit|too many|seconds/i.test(message)) return "تعداد درخواست زیاد است؛ کمی صبر کن و دوباره امتحان کن.";
  if (/invalid|expired|token/i.test(message)) return "کد اشتباه است یا منقضی شده؛ کد جدید بگیر.";
  if (/signups? not allowed|not allowed for otp/i.test(message)) return "ثبت‌نام کاربر جدید در این پروژه بسته است؛ با ایمیلی که قبلاً ساخته‌ای وارد شو.";
  if (/failed to fetch|network/i.test(message)) return "اتصال اینترنت برقرار نیست.";
  return message || "ورود انجام نشد.";
};

export async function sendLoginCode(email: string): Promise<void> {
  const client = cloudClient();
  if (!client) throw new Error("Supabase برای این برنامه تنظیم نشده است.");
  const { error } = await client.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
  if (error) throw new Error(authError(error.message));
}

export async function verifyLoginCode(email: string, code: string): Promise<void> {
  const client = cloudClient();
  if (!client) throw new Error("Supabase برای این برنامه تنظیم نشده است.");
  const { error } = await client.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
  if (error) throw new Error(authError(error.message));
}

export async function signOutCloud(): Promise<void> {
  await cloudClient()?.auth.signOut();
}
