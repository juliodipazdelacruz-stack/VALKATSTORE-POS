import {
	Card,
	CardContent,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/shared/components/ui/card";
import { Delta, DeltaIcon, DeltaValue } from "@/shared/components/delta";

const stats = [{
    label: "Total revenue",
    value: "$284,920",
    delta: 8.2,
    hint: "vs prior 30 days",
}, {
    label: "Orders",
    value: "1,842",
    delta: 4.1,
    hint: "vs prior 30 days",
}, {
    label: "Average order value",
    value: "$154.60",
    delta: -1.3,
    hint: "vs prior 30 days",
}, {
    label: "Store conversion",
    value: "3.06%",
    delta: 0.6,
    hint: "vs prior 30 days",
}];

export function DashboardStats() {
	return (
		<>
			{stats.map((s) => (
				<StatCard key={s.label} stat={s} />
			))}
		</>
	);
}

function StatCard({
    stat
}) {
	const { label, value, delta, hint } = stat;
	return (
		<Card>
			<CardHeader>
				<CardTitle className="font-normal text-muted-foreground text-xs">
					{label}
				</CardTitle>
			</CardHeader>
			<CardContent>
				<p className="text-balance font-semibold text-2xl tabular-nums tracking-tight">
					{value}
				</p>
			</CardContent>
			<CardFooter className="gap-1.5 text-xs">
				<Delta value={delta} variant="default">
					<DeltaIcon />
					<DeltaValue />
				</Delta>
				<span className="text-pretty text-muted-foreground">{hint}</span>
			</CardFooter>
		</Card>
	);
}
