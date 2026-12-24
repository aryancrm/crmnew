// The data table's dashed filter button (shadcn/ui's tasks example): a checklist with counts in a
// popover; the picked values show as badges on the button. Used by Employees and Users (PLAN 52).
import { Check, CirclePlus } from "lucide-react";
import { Badge } from "./badge";
import { Button } from "./button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "./command";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { Separator } from "./separator";
import { cn } from "./utils";

export type FacetOption = { value: string; label: string; count?: number };

export function FacetedFilter({ title, options, selected, onChange }: { title: string; options: FacetOption[]; selected: string[]; onChange: (next: string[]) => void }) {
  const picked = new Set(selected);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 border-dashed">
          <CirclePlus />
          {title}
          {picked.size > 0 && (
            <>
              <Separator orientation="vertical" className="mx-1 h-4" />
              <Badge variant="secondary" className="rounded-sm px-1 font-normal lg:hidden">
                {picked.size}
              </Badge>
              <div className="hidden gap-1 lg:flex">
                {picked.size > 2 ? (
                  <Badge variant="secondary" className="rounded-sm px-1 font-normal">
                    {picked.size} selected
                  </Badge>
                ) : (
                  options
                    .filter((one) => picked.has(one.value))
                    .map((one) => (
                      <Badge variant="secondary" key={one.value} className="rounded-sm px-1 font-normal">
                        {one.label}
                      </Badge>
                    ))
                )}
              </div>
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[220px] p-0" align="start">
        <Command>
          <CommandInput placeholder={title} />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            <CommandGroup>
              {options.map((one) => {
                const on = picked.has(one.value);
                return (
                  <CommandItem
                    key={one.value}
                    onSelect={() => {
                      const next = new Set(picked);
                      if (on) next.delete(one.value);
                      else next.add(one.value);
                      onChange([...next]);
                    }}
                  >
                    <div className={cn("flex size-4 items-center justify-center rounded-[4px] border", on ? "border-primary bg-primary text-primary-foreground" : "border-slate-300 [&_svg]:invisible")}>
                      <Check className="size-3.5" />
                    </div>
                    <span>{one.label}</span>
                    {one.count !== undefined && <span className="ml-auto font-mono text-xs text-muted-foreground">{one.count}</span>}
                  </CommandItem>
                );
              })}
            </CommandGroup>
            {picked.size > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem onSelect={() => onChange([])} className="justify-center text-center">
                    Clear filters
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
