import { CategoryRankChart } from "@/shared/components/category-rank-chart";
import { QuickActions } from "@/shared/components/quick-actions";
import { RefundReturnRateChart } from "@/shared/components/refund-return-rate-chart";
import { RevenueChart } from "@/shared/components/revenue-chart";
import { DashboardStats } from "@/shared/components/stats";

export function Dashboard() {
	return (
		<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
			<DashboardStats />
			<RevenueChart />
			<RefundReturnRateChart />
			<CategoryRankChart />
			<QuickActions />
		</div>
	);
}
