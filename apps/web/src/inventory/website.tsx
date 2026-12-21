// What the company's website has of each medicine (14 Dec, Aryan's boss: "do encoding under 2MG
// products, map with our 2MG website and keep it real time sync"). Every medicine here is on the
// website under its own id; its price there is its Website price (else the SRP) and its stock the
// pieces on the shelf. A save in the CRM sends what changed within seconds; this page says, for
// each medicine, whether the website has it as it is now, and which still need a price.

import type { WebsiteBoard, WebsiteMedicine } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { Card, count, PageHead, PageState, Pill, peso, timeLabel } from "../ui";
import { NoResults } from "../no-results";
import { medicineLabel } from "./names";
import { StockViews } from "./views";

type Show = "" | "selling" | "noprice" | "out" | "waiting" | "off";

const FILTERS: {
	key: Show;
	label: string;
	test: (row: WebsiteMedicine) => boolean;
}[] = [
	{ key: "", label: "All medicines", test: () => true },
	{
		key: "selling",
		label: "On sale there",
		test: (row) => row.active && row.price > 0 && row.onHand > 0,
	},
	{
		key: "noprice",
		label: "No website price",
		test: (row) => row.active && row.priceFrom !== "website",
	},
	{
		key: "out",
		label: "Shows out of stock",
		test: (row) => row.active && row.onHand <= 0,
	},
	{
		key: "waiting",
		label: "Waiting to send",
		test: (row) => row.sync !== "sent",
	},
	{ key: "off", label: "Not sold (inactive)", test: (row) => !row.active },
];

const EMPTY: Record<Show, string> = {
	"": "No medicine yet.",
	selling: "Nothing is on sale there: a medicine needs a price and stock.",
	noprice: "Every medicine has its Website price.",
	out: "Every medicine on the website has stock.",
	waiting: "The website has every medicine as it is now.",
	off: "No medicine is marked as not sold.",
};

export function WebsitePage() {
	const query = useQuery({
		queryKey: ["inventory", "website"],
		queryFn: () => api<WebsiteBoard>("/api/inventory/website"),
		// A change goes in seconds: the page follows it.
		refetchInterval: 10_000,
	});
	const [params, setParams] = useSearchParams();
	const show = (params.get("show") ?? "") as Show;
	const [search, setSearch] = useState("");
	const rows = useMemo(() => {
		const test =
			(FILTERS.find((one) => one.key === show) ?? FILTERS[0])?.test ??
			(() => true);
		const words = search.trim().toLowerCase();
		return (query.data?.rows ?? []).filter(
			(row) =>
				test(row) &&
				(!words ||
					`${row.name} ${row.strength ?? ""} ${row.code ?? ""}`
						.toLowerCase()
						.includes(words)),
		);
	}, [query.data, show, search]);

	if (!query.data)
		return <PageState query={query} what="the website's medicines" />;
	const { site } = query.data;
	const all = query.data.rows;
	// With no website joined there is nothing sent or waiting: that column and filter would mislead.
	const linked = Boolean(site?.linkOn);
	const head =
		"border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase";

	return (
		<div className="mx-auto flex max-w-[96rem] flex-col gap-4">
			<PageHead
				title="Medicines & stock"
				sub="What the website shows of each medicine: its price and the stock it can sell"
			/>
			<StockViews />

			<Card className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-[13px]">
				{!site ? (
					<span>
						<b>No website is connected.</b> The Admin connects it under
						Channels; then every medicine here goes to it.
					</span>
				) : !site.linkOn ? (
					<span>
						<b>{site.name}</b>: the stock link is off. The Admin turns it on
						under Channels (the website's catalogue address).
					</span>
				) : (
					<>
						<span className="inline-flex items-center gap-2">
							<span
								className={`size-2 rounded-full ${site.error ? "bg-rose-600" : "bg-emerald-600"}`}
								aria-hidden="true"
							/>
							<b>{site.name}</b>
							{site.error ? (
								<span className="text-bad">
									did not take the last send: {site.error}
								</span>
							) : (
								<span>joined</span>
							)}
						</span>
						<span className="text-ink-2">
							A change saved here goes to the website within seconds.
							{site.sentAt ? ` Last sent ${timeLabel(site.sentAt)}.` : ""}
						</span>
					</>
				)}
			</Card>

			<nav aria-label="Show" className="flex flex-wrap gap-2">
				{FILTERS.filter((filter) => linked || filter.key !== "waiting").map(
					(filter) => {
						const value = all.filter(filter.test).length;
						const on = show === filter.key;
						const alarm =
							(filter.key === "noprice" || filter.key === "waiting") &&
							value > 0;
						return (
							<Link
								key={filter.key}
								to={filter.key ? `?show=${filter.key}` : "?"}
								aria-current={on ? "true" : undefined}
								className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ring-1 ${
									on
										? "bg-slate-900 text-white ring-slate-900"
										: "bg-white text-ink ring-slate-200 hover:bg-slate-50"
								}`}
							>
								{filter.label}
								<span
									className={`tabular-nums ${on ? "text-white/80" : alarm ? "text-amber-700" : "text-ink-2"}`}
								>
									{count(value)}
								</span>
							</Link>
						);
					},
				)}
			</nav>

			<div className="relative">
				<Search
					size={17}
					className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-2"
					aria-hidden="true"
				/>
				<input
					aria-label="Search a medicine"
					placeholder="Search by name or SKU"
					value={search}
					onChange={(event) => setSearch(event.target.value)}
					className="field pl-10"
				/>
			</div>

			{rows.length === 0 ? (
				<NoResults title={search ? "No medicine by that name." : EMPTY[show]}>
					{(search || show) && (
						<button
							type="button"
							className="text-[13px] font-semibold text-brand-dark hover:underline"
							onClick={() => {
								setSearch("");
								setParams({});
							}}
						>
							Show all
						</button>
					)}
				</NoResults>
			) : (
				<Card className="overflow-x-auto p-0">
					<table className="w-full text-[13px]">
						<thead>
							<tr className="text-left">
								<th className={head}>Medicine</th>
								<th className={head}>SKU</th>
								<th className={`${head} text-right`}>Price there · a piece</th>
								<th className={`${head} text-right`}>A pack</th>
								<th className={`${head} text-right`}>Stock it shows</th>
								{linked && <th className={head}>On the website</th>}
							</tr>
						</thead>
						<tbody>
							{rows.map((row) => (
								<tr
									key={row.medicineId}
									className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
								>
									<td className="px-3 py-2.5">
										<Link
											to={`/medicines/${row.medicineId}`}
											className="font-semibold text-brand-dark hover:underline"
										>
											{medicineLabel(row.name, row.strength)}
										</Link>
										{!row.active && (
											<div className="text-[12px] text-ink-2">
												Not sold: hidden on the website
											</div>
										)}
									</td>
									<td className="px-3 py-2.5 text-ink-2 tabular-nums">
										{row.code ?? "—"}
									</td>
									<td className="px-3 py-2.5 text-right tabular-nums">
										{row.priceFrom === "none" ? (
											<span className="font-semibold text-bad">No price</span>
										) : (
											<>
												{row.salePrice !== null ? (
													<>
														<s className="text-ink-2">
															{peso(Math.round(row.price * 100))}
														</s>{" "}
														<b>{peso(Math.round(row.salePrice * 100))}</b>
													</>
												) : (
													peso(Math.round(row.price * 100))
												)}
												<div
													className={`text-[12px] ${row.priceFrom === "website" ? "text-ink-2" : "text-amber-700"}`}
												>
													{row.priceFrom === "website"
														? "Website price"
														: "No Website price: the SRP"}
												</div>
											</>
										)}
									</td>
									<td className="px-3 py-2.5 text-right tabular-nums">
										{row.priceFrom === "none"
											? "—"
											: peso(Math.round(row.packPrice * 100))}
										{row.packUnits > 1 && (
											<div className="text-[12px] text-ink-2">
												{count(row.packUnits)} a pack
											</div>
										)}
									</td>
									<td
										className={`px-3 py-2.5 text-right tabular-nums ${row.onHand <= 0 ? "font-semibold text-bad" : ""}`}
									>
										{row.onHand <= 0 ? "Out of stock" : count(row.onHand)}
									</td>
									{linked && (
										<td className="px-3 py-2.5">
											{row.sync === "sent" ? (
												<Pill tone="good">Up to date</Pill>
											) : row.sync === "waiting" ? (
												<Pill tone="warn">Changed: going now</Pill>
											) : (
												<Pill tone="info">New: going now</Pill>
											)}
											{row.sentAt && (
												<div className="mt-0.5 text-[12px] text-ink-2">
													Sent {timeLabel(row.sentAt)}
												</div>
											)}
										</td>
									)}
								</tr>
							))}
						</tbody>
					</table>
				</Card>
			)}
		</div>
	);
}
