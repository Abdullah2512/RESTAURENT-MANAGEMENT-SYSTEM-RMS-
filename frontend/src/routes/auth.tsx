import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChefHat, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Synexus RMS" },
      {
        name: "description",
        content:
          "Sign in to Synexus RMS to manage restaurant purchasing, inventory, kitchen, POS and finance operations.",
      },
      { property: "og:title", content: "Sign in — Synexus RMS" },
      {
        property: "og:description",
        content: "Access the Synexus restaurant management console.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

const emailSchema = z.string().trim().email("Enter a valid email address").max(255);
const passwordSchema = z.string().min(8, "Password must be at least 8 characters").max(72);
const nameSchema = z.string().trim().min(2, "Enter your full name").max(120);

type Mode = "signin" | "signup" | "reset";

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      if (data.session) {
        navigate({ to: "/dashboard", replace: true });
      } else {
        setChecking(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const parsedEmail = emailSchema.safeParse(email);
      if (!parsedEmail.success) {
        toast.error(parsedEmail.error.issues[0]?.message ?? "Invalid email");
        return;
      }

      if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(parsedEmail.data, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        toast.success("Password reset link sent. Check your inbox.");
        setMode("signin");
        return;
      }

      const parsedPassword = passwordSchema.safeParse(password);
      if (!parsedPassword.success) {
        toast.error(parsedPassword.error.issues[0]?.message ?? "Invalid password");
        return;
      }

      if (mode === "signup") {
        const parsedName = nameSchema.safeParse(fullName);
        if (!parsedName.success) {
          toast.error(parsedName.error.issues[0]?.message ?? "Invalid name");
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: parsedEmail.data,
          password: parsedPassword.data,
          options: {
            emailRedirectTo: window.location.origin,
            data: { full_name: parsedName.data },
          },
        });
        if (error) throw error;
        if (data.session) {
          navigate({ to: "/dashboard", replace: true });
        } else {
          toast.success("Account created. Confirm your email to sign in.");
          setMode("signin");
        }
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: parsedEmail.data,
        password: parsedPassword.data,
      });
      if (error) throw error;
      navigate({ to: "/dashboard", replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  const [googleBusy, setGoogleBusy] = useState(false);

  async function handleGoogleSignIn() {
    setGoogleBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth`,
        },
      });
      if (error) throw error;
      if (data?.url) {
        window.location.assign(data.url);
        return;
      }
      toast.success("Redirecting to Google for authentication...");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Google sign-in failed");
      setGoogleBusy(false);
    }
  }

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-surface p-12 lg:flex">
        <div className="grid-noise pointer-events-none absolute inset-0" />
        <div className="relative flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-gradient-brand shadow-soft">
            <ChefHat className="size-5 text-primary-foreground" />
          </span>
          <span className="font-display text-lg font-bold">Synexus RMS</span>
        </div>

        <div className="relative max-w-md">
          <h1 className="font-display text-4xl font-extrabold leading-tight">
            From <span className="text-gradient-brand">supplier</span> to plate to profit.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            One console for procurement, stock ledgers, recipe costing, kitchen routing, POS
            settlement and the accounting entries behind every sale.
          </p>
          <dl className="mt-10 grid grid-cols-3 gap-4">
            {[
              { value: "12", label: "Operational roles" },
              { value: "307", label: "Granular permissions" },
              { value: "30", label: "SRS modules mapped" },
            ].map((stat) => (
              <div key={stat.label}>
                <dt className="stat-tabular font-display text-2xl font-bold">{stat.value}</dt>
                <dd className="text-xs text-muted-foreground">{stat.label}</dd>
              </div>
            ))}
          </dl>
        </div>

        <p className="relative text-xs text-muted-foreground">
          Multi-branch ready · Role-based access · Full audit trail
        </p>
      </section>

      <section className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm animate-rise">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-brand">
              <ChefHat className="size-4 text-primary-foreground" />
            </span>
            <span className="font-display font-bold">Synexus RMS</span>
          </div>

          <h2 className="font-display text-2xl font-bold">
            {mode === "signup"
              ? "Create your account"
              : mode === "reset"
                ? "Reset your password"
                : "Welcome back"}
          </h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {mode === "signup"
              ? "The first account created becomes the Owner."
              : mode === "reset"
                ? "We'll email you a secure reset link."
                : "Sign in to your restaurant console."}
          </p>

          {mode !== "reset" && (
            <Tabs
              value={mode}
              onValueChange={(value) => setMode(value as Mode)}
              className="mt-6 w-full"
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="signin">Sign in</TabsTrigger>
                <TabsTrigger value="signup">Sign up</TabsTrigger>
              </TabsList>
              <TabsContent value="signin" />
              <TabsContent value="signup" />
            </Tabs>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === "signup" && (
              <div className="space-y-2">
                <Label htmlFor="fullName">Full name</Label>
                <Input
                  id="fullName"
                  autoComplete="name"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder="Ayesha Khan"
                  maxLength={120}
                  required
                />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">Work email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@restaurant.com"
                maxLength={255}
                required
              />
            </div>

            {mode !== "reset" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => setMode("reset")}
                      className="text-xs text-primary underline-offset-4 hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <Input
                  id="password"
                  type="password"
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  minLength={8}
                  maxLength={72}
                  required
                />
              </div>
            )}

            <Button type="submit" className="w-full" disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              {mode === "signup"
                ? "Create account"
                : mode === "reset"
                  ? "Send reset link"
                  : "Sign in"}
            </Button>

            {/* Google OAuth button — placed inside the form so it displays directly under the existing inputs */}
            {mode !== 'reset' && (
              <div className="mt-4">
                <div className="my-4 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  <span>or</span>
                  <span className="h-px flex-1 bg-border" />
                </div>

                <Button
                  type="button"
                  className="w-full flex items-center justify-center gap-2"
                  disabled={googleBusy}
                  onClick={handleGoogleSignIn}
                >
                  {googleBusy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="size-4">
                      <path fill="#fbc02d" d="M43.6 20.5H42V20H24v8h11.3C34.7 32.9 30 36 24 36c-7.7 0-14-6.3-14-14s6.3-14 14-14c3.7 0 7 1.4 9.6 3.7l6.8-6.8C34.6 2.9 29.6 1 24 1 11.9 1 2 10.9 2 23s9.9 22 22 22c11 0 21-8 22  -22c0-1.3-.1-2.6-.4-3.8z"/>
                      <path fill="#e53935" d="M6.3 14.7l7.4 5.4C15.2 17.4 19.3 14 24 14c3.7 0 7 1.4 9.6 3.7l6.8-6.8C34.6 2.9 29.6 1 24 1 15.8 1 8.7 5.6 6.3 14.7z"/>
                      <path fill="#4caf50" d="M24 47c5.7 0 10.7-1.9 14.4-5.2l-6.8-6.8C30.9 34.6 27 36 24 36c-6 0-10.7-3.1-13.3-7.6L6.3 33.3C8.7 41.4 15.8 47 24 47z"/>
                      <path fill="#1976d2" d="M43.6 20.5H42V20H24v8h11.3c-1 2.3-2.7 4.3-4.9 5.7v.1c3.6-1.3 6.6-3.9 8.7-7.3 0 0 0-4.2 0-7z"/>
                    </svg>
                  )}

                  <span>Continue with Google</span>
                </Button>

                <p className="mt-2 text-center text-xs text-muted-foreground">
                  Use Google to sign in. Account creation and role routing will follow the existing flow.
                </p>
              </div>
            )}
          </form>

          {mode === "reset" && (
            <button
              type="button"
              onClick={() => setMode("signin")}
              className="mt-4 w-full text-center text-xs text-muted-foreground underline-offset-4 hover:underline"
            >
              Back to sign in
            </button>
          )}

        </div>
      </section>
    </div>
  );
}
