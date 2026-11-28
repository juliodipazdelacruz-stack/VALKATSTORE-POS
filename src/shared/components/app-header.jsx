"use client";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { AppBreadcrumbs } from "@/shared/components/app-breadcrumbs";
import { CustomSidebarTrigger } from "@/shared/components/custom-sidebar-trigger";
import { navLinks } from "@/shared/components/app-shared";
import { NavUser } from "@/shared/components/nav-user";
import { BellIcon } from "lucide-react";

export function AppHeader({
    pathname
}) {
	const activeItem = navLinks.find((item) => item.path === pathname);
	return (
		<header
			className={cn(
				"pxx-4 mb-6 flex items-center justify-between gap-2 md:px-2"
			)}
		>
			<div className="flex items-center gap-3">
				<CustomSidebarTrigger />
				<Separator
					className="mr-2 h-4 data-[orientation=vertical]:self-center"
					orientation="vertical"
				/>
				<AppBreadcrumbs page={activeItem} />
			</div>
			<div className="flex items-center gap-3">
				<Button aria-label="Notifications" size="icon" variant="ghost">
					<BellIcon
					/>
				</Button>
				<Separator
					className="h-4 data-[orientation=vertical]:self-center"
					orientation="vertical"
				/>
				<NavUser />
			</div>
		</header>
	);
}
