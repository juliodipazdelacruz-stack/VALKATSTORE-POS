import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";
import { AppHeader } from "@/shared/components/app-header";
import { AppSidebar } from "@/shared/components/app-sidebar";

export function AppShell({
    children,
    pathname = "#/dashboard"
}) {
	return (
		<SidebarProvider>
			<AppSidebar pathname={pathname} />
			<SidebarInset className="p-4 md:p-6">
				<AppHeader pathname={pathname} />
				<div className="flex flex-1 flex-col gap-4">{children}</div>
			</SidebarInset>
		</SidebarProvider>
	);
}
