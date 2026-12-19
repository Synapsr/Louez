import { Badge } from "@louez/ui";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSection } from "./design-system-section";
import {
  BACKLOG_GROUPS,
  BACKLOG_REASON_LABELS,
  BACKLOG_TOTAL,
  type BacklogItem,
} from "./design-system.backlog";

const BacklogRow = ({ item }: { item: BacklogItem }) => (
  <li className="grid gap-s px-xl py-l lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-xl">
    <div className="min-w-0 space-y-xs">
      <div className="flex flex-wrap items-center gap-xs">
        <p className="text-body-m me-xs font-medium">{item.title}</p>
        <span className="flex shrink-0 gap-xs">
          <Badge variant="outline" size="sm">
            Vague {item.wave}
          </Badge>
          <Badge variant="secondary" size="sm">
            {BACKLOG_REASON_LABELS[item.reason]}
          </Badge>
        </span>
      </div>
      <p className="text-muted-foreground text-body-s text-pretty">{item.needs}</p>
    </div>
    <ul className="min-w-0 space-y-xxs">
      {item.files.map((file) => (
        <li key={file} className="text-muted-foreground font-data text-body-xs break-words">
          {file}
        </li>
      ))}
    </ul>
  </li>
);

/** What waves 0 to 3 left out, grouped by what each item waits for. */
export const BacklogSection = () => (
  <DesignSystemSection
    id="laisse-de-cote"
    title="Laissé de côté"
    description={`${BACKLOG_TOTAL} chantiers que les vagues 0 à 3 n'ont pas faits : les exclusions du plan, ce que les lots ont sauté ou laissé à moitié, les décisions ouvertes des revues et la suite de l'audit. Chemins relatifs à apps/web, sauf packages/.`}
  >
    <ol className="grid grid-cols-2 gap-m sm:grid-cols-3 lg:grid-cols-5">
      {BACKLOG_GROUPS.map((group) => (
        <li key={group.id}>
          <a
            href={`#${group.id}`}
            className="bg-card shadow-card hover:bg-muted block h-full space-y-xxs corner-l px-l py-m"
          >
            <span className="font-display text-display-xxs block font-medium tabular-nums">
              {group.items.length}
            </span>
            <span className="text-muted-foreground text-body-s block text-pretty">
              {group.title}
            </span>
          </a>
        </li>
      ))}
    </ol>
    {BACKLOG_GROUPS.map((group) => (
      <DesignSystemGroup
        key={group.id}
        id={group.id}
        title={`${group.title} · ${group.items.length}`}
        note={group.note}
      >
        <ul className="bg-card shadow-card divide-y divide-border corner-l">
          {group.items.map((item) => (
            <BacklogRow key={item.title} item={item} />
          ))}
        </ul>
      </DesignSystemGroup>
    ))}
  </DesignSystemSection>
);
