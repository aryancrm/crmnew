// The vendor box of every buying form (16 Dec: our own list, not the browser's drop-down): type or
// pick; one not on the list is added from here, with the name already typed.

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PickNote, PickOne } from "../combo-pick";
import { NewVendorDialog } from "./vendors";

export type VendorChoice = { id: number; name: string; currency: string; paymentTerms?: string | null };

export function VendorPick({
  vendors,
  value,
  onChange,
  placeholder = "Type or pick the vendor",
  className = "",
}: {
  vendors: VendorChoice[];
  value: number | null;
  onChange: (vendor: VendorChoice | null) => void;
  placeholder?: string;
  className?: string;
}) {
  const queries = useQueryClient();
  const [adding, setAdding] = useState<string | null>(null);
  return (
    <>
      <PickOne
        className={className}
        label="Vendor"
        placeholder={placeholder}
        rows={vendors.map((one) => ({ key: String(one.id), label: one.name, sub: [one.currency, one.paymentTerms].filter(Boolean).join(" · ") }))}
        value={value ? String(value) : null}
        onPick={(row) => onChange(vendors.find((one) => String(one.id) === row?.key) ?? null)}
        extra={(typed, close, found) => (
          <PickNote>
            <span>{typed && found ? "Not one of these?" : typed ? `“${typed}” not on the list?` : "A vendor not on the list?"}</span>
            <button
              type="button"
              className="font-semibold text-brand-dark hover:underline"
              onClick={() => {
                close();
                setAdding(typed);
              }}
            >
              + Add {typed ? `“${typed}”` : "a new vendor"}
            </button>
          </PickNote>
        )}
      />
      {adding !== null && (
        <NewVendorDialog
          name={adding || undefined}
          onClose={() => setAdding(null)}
          onSaved={async (id, name) => {
            await queries.invalidateQueries({ queryKey: ["books", "choices"] });
            setAdding(null);
            onChange({ id, name, currency: "PHP" });
          }}
        />
      )}
    </>
  );
}
