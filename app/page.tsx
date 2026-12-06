import { connection } from "next/server";
import { Suspense } from "react";
import { ColdEmailCrowdHero } from "@/components/ui/cold-email-crowd-hero";
import { createClient } from "@/lib/supabase/server";

async function HomeAuthHero() {
  await connection();
  let isAuthenticated = false;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    isAuthenticated = Boolean(user);
  } catch {
    isAuthenticated = false;
  }

  return <ColdEmailCrowdHero isAuthenticated={isAuthenticated} />;
}

export default function HomePage() {
  return (
    <main className="min-h-screen w-full overflow-x-hidden">
      <Suspense fallback={<ColdEmailCrowdHero isAuthenticated={false} />}>
        <HomeAuthHero />
      </Suspense>
    </main>
  );
}
