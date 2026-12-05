import { redirect } from "next/navigation";
import { Sidebar } from "@/components/nav/sidebar";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { getSignedInUser } from "@/server/auth";
import { cachedBusinessName } from "@/server/cached";
import { lowStockCount } from "@/server/services/inventory";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSignedInUser();
  if (!user) redirect("/login");
  // The admin chose this login's password: nothing else opens until the person chooses their own.
  if (user.mustChangePassword) redirect("/password");
  const [lowCount, businessName] = await Promise.all([lowStockCount(), cachedBusinessName()]);

  return (
    <ThemeProvider>
      <title>{businessName}</title>
      <div className="min-h-svh">
        <Sidebar businessName={businessName} fullName={user.fullName} role={user.role} lowStockCount={lowCount} />
        <main className="px-4 py-6 md:ml-60 md:px-8 md:py-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </ThemeProvider>
  );
}
