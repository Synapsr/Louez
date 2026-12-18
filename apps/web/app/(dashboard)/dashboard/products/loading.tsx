import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

import {
  DataTableSkeleton,
  ListCardsSkeleton,
  ListSkeleton,
  ListToolbarSkeleton,
  TabsSkeleton,
} from "@/components/dashboard/shared/page-skeletons";

// The page's own breakpoints (products-page-content.tsx, products-filters-view.tsx,
// products-table.tsx): the bar joins the tabs' row at 60rem of filters, the
// table takes over from the cards at 53rem of list, the rentals show at 56rem.
const RENTALS = "hidden @[56rem]/products:table-cell w-36";

/**
 * The catalogue as it lands: the title and its add button, the status tabs
 * and the bar (search, categories, grouping), then the table's columns, or
 * the cards on a phone and a narrow list.
 */
export default function ProductsLoading() {
  return (
    <div className="@container/products-page space-y-xl sm:space-y-xxl">
      <PageHeaderSkeleton actions={["size-9 sm:w-36"]} />

      <div className="space-y-l sm:space-y-xl">
        <div className="@container/products-filters">
          <div className="flex flex-wrap items-center justify-between gap-x-m gap-y-l sm:gap-y-xl">
            <TabsSkeleton
              widths={["w-12", "w-16", "w-16", "w-20"]}
              className="basis-full @[60rem]/products-filters:basis-auto"
            />
            <ListToolbarSkeleton
              controls={["flex-1 max-sm:basis-full sm:w-64 sm:flex-none", "w-full sm:w-50"]}
              end={["w-44"]}
              className="basis-full @[60rem]/products-filters:flex-none @[60rem]/products-filters:basis-auto"
            />
          </div>
        </div>

        <div className="@container/products">
          <ListSkeleton
            tableClassName="hidden @[53rem]/products:block"
            cardsClassName="@[53rem]/products:hidden"
            table={
              <DataTableSkeleton
                columns={[
                  { cell: "thumb", className: "w-[80px]" },
                  { cell: "text", className: "min-w-40" },
                  { cell: "text", width: "w-20", className: "min-w-24" },
                  { cell: "number", width: "w-16", className: RENTALS },
                  { cell: "number", align: "end", className: "w-24" },
                  { cell: "number", align: "center", width: "w-6", className: "w-24" },
                  { cell: "badge", className: "w-32" },
                  { cell: "menu", className: "w-0" },
                ]}
              />
            }
            cards={<ListCardsSkeleton leading="thumb" trailing="menu" rows={7} />}
          />
        </div>
      </div>
    </div>
  );
}
