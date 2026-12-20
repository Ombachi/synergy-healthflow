import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { lookupSignInHome } from "@/lib/sign-in-lookup";

export const Route = createFileRoute("/auth")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sign in — Litu Vault" },
      { name: "description", content: "Sign in to your Litu Vault healthcare workspace or patient account." },
      { property: "og:title", content: "Sign in — Litu Vault" },
      { property: "og:description", content: "Secure access to your Litu Vault account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

/** Minimum password length enforced at sign-up (matches the backend policy). */
const MIN_PASSWORD_LENGTH = 12;

function AuthPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);

  // Works out the person's own workstation first, then opens it directly: no stop on a page they do not use.
  const goHome = useCallback(async (userId: string) => {
    const home = await lookupSignInHome(userId);
    router.history.replace(home);
  }, [router]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) void goHome(data.session.user.id);
    });
  }, [goHome]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setBusy(false);
      return toast.error(error.message);
    }
    // The button stays on "Signing in..." until the destination is known.
    await goHome(data.user.id);
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) {
      return toast.error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    }
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({

      email,
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: { full_name: fullName },
      },
    });
    if (error) {
      setBusy(false);
      return toast.error(error.message);
    }
    toast.success("Account created. Check your email if confirmation is required.");
    // Without a session the email still has to be confirmed, so the person stays here to sign in afterwards.
    if (data.session) await goHome(data.session.user.id);
    else setBusy(false);
  }

  async function handleGoogle() {
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (result.error) return toast.error(result.error.message ?? "Google sign-in failed");
    if (result.redirected) return;
    const { data } = await supabase.auth.getUser();
    if (data.user) await goHome(data.user.id);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-lg border bg-card p-6 shadow-sm">
        <h1 className="text-2xl font-semibold">Welcome to Litu Vault</h1>


        <Tabs defaultValue="signin" className="mt-6">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="signin">Sign in</TabsTrigger>
            <TabsTrigger value="signup">Sign up</TabsTrigger>
          </TabsList>

          <TabsContent value="signin">
            <form onSubmit={handleSignIn} className="space-y-3">
              <div>
                <Label htmlFor="si-email">Email</Label>
                <Input id="si-email" type="email" required value={email}
                  onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="si-pw">Password</Label>
                <Input id="si-pw" type="password" required value={password}
                  onChange={(e) => setPassword(e.target.value)} />
              </div>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? "Signing in..." : "Sign in"}
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="signup">
            <form onSubmit={handleSignUp} className="space-y-3">
              <div>
                <Label htmlFor="su-name">Full name</Label>
                <Input id="su-name" required value={fullName}
                  onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="su-email">Email</Label>
                <Input id="su-email" type="email" required value={email}
                  onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="su-pw">Password</Label>
                <Input id="su-pw" type="password" required minLength={MIN_PASSWORD_LENGTH} value={password}
                  onChange={(e) => setPassword(e.target.value)} />
                <p className="mt-1 text-xs text-muted-foreground">
                  At least {MIN_PASSWORD_LENGTH} characters. Passwords found in known data breaches are rejected.
                </p>

              </div>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? "Creating..." : "Create account"}
              </Button>
            </form>
          </TabsContent>
        </Tabs>

        <div className="my-4 flex items-center gap-2 text-xs text-muted-foreground">
          <div className="h-px flex-1 bg-border" />
          OR
          <div className="h-px flex-1 bg-border" />
        </div>
        <Button variant="outline" className="w-full" onClick={handleGoogle}>
          Continue with Google
        </Button>
      </div>
    </div>
  );
}
