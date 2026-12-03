// Government Bidding's product list (the bidding team, 3 Dec 2026), as the team's old system had it:
// the medicines the tenders are screened against, by generic name, brand and dosage, with the stock
// we have of each. Read only: the medicines are kept in Inventory.

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api";
import { CARD, PageHead, PageState, Tile, count } from "../ui";

type Product = { id: number; generic: string; brand: string; dosage: string | null; stock: number };
type Products = { products: Product[]; molecules: number; archived: number };

export function BidProductsPage() {
  const [find, setFind] = useState("");
  const query = useQuery({ queryKey: ["tenders", "products"], queryFn: () => api<Products>("/api/bidding/products") });
  const list = query.data?.products;
  const words = find.trim().toLowerCase();
  const inStock = (list ?? []).filter((one) => one.stock > 0).length;
  const shown = (list ?? []).filter(
    (one) => !words || [one.generic, one.brand, one.dosage ?? ""].some((text) => text.toLowerCase().includes(words)),
  );

  return (
    <div className="mx-auto max-w-screen-lg space-y-3">
      <PageHead
        title="Product list"
        sub="The medicines PhilGEPS and PS-PhilGEPS tenders are screened against: a tender counts when it asks for one of these molecules in one of these dosages."
      />
      {!query.data || !list ? (
        <PageState query={query} what="the product list" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Molecules" tone="good" value={count(query.data.molecules)} sub="tenders are screened for these" />
            <Tile label="Active products" value={count(list.length)} sub="molecule and dosage pairs" />
            <Tile
              label="In stock"
              tone={inStock < list.length ? "warn" : "good"}
              value={count(inStock)}
              sub={inStock < list.length ? `${count(list.length - inStock)} with none on hand` : "every product has stock"}
            />
            <Tile label="Archived" value={count(query.data.archived)} sub="kept, not screened for" />
          </div>
          <input
            value={find}
            onChange={(event) => setFind(event.target.value)}
            placeholder="Search by generic name, brand or dosage"
            aria-label="Search by generic name, brand or dosage"
            className="h-9 w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 text-[14px]"
          />
          <section className={`${CARD} overflow-x-auto`}>
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-slate-100 text-[12px] text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">No.</th>
                  <th className="px-2 py-2 font-medium">Generic name</th>
                  <th className="px-2 py-2 font-medium">Brand name</th>
                  <th className="px-2 py-2 font-medium">Dosage</th>
                  <th className="px-4 py-2 text-right font-medium" title="Pieces on hand that have not expired, in every warehouse">
                    Stock
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-4 text-slate-500">
                      {list.length === 0 ? "No medicine on the list yet." : "No product by that name."}
                    </td>
                  </tr>
                )}
                {shown.map((one, index) => (
                  <tr key={one.id}>
                    <td className="px-4 py-2.5 text-slate-500 tabular-nums">{index + 1}</td>
                    <td className="px-2 py-2.5 font-medium text-slate-900">{one.generic}</td>
                    <td className="px-2 py-2.5 text-slate-800">{one.brand}</td>
                    <td className="px-2 py-2.5 text-slate-800">{one.dosage ?? "—"}</td>
                    <td className={`px-4 py-2.5 text-right tabular-nums ${one.stock > 0 ? "text-slate-900" : "text-slate-400"}`}>
                      {one.stock > 0 ? `${count(one.stock)} pcs` : "None"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
