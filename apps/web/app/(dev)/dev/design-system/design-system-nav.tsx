import { DESIGN_SYSTEM_NAV } from "./design-system.constants";

/** The board's table of contents: a scrolling strip on a phone, a sticky column from `lg`. */
export const DesignSystemNav = () => (
  <nav
    aria-label="Sections du design system"
    className="min-w-0 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto"
  >
    <ol className="flex gap-xs overflow-x-auto pb-xs lg:flex-col lg:overflow-visible lg:pb-zero">
      {DESIGN_SYSTEM_NAV.map((item) => (
        <li key={item.id} className="shrink-0">
          <a
            href={`#${item.id}`}
            className="text-foreground hover:bg-muted block corner-m px-m py-xs text-body-m font-medium whitespace-nowrap"
          >
            {item.label}
          </a>
          {item.children && (
            <ol className="hidden space-y-xxs ps-m pb-s lg:block">
              {item.children.map((child) => (
                <li key={child.id}>
                  <a
                    href={`#${child.id}`}
                    className="text-muted-foreground hover:text-foreground hover:bg-muted block corner-m px-m py-xxs text-body-s"
                  >
                    {child.label}
                  </a>
                </li>
              ))}
            </ol>
          )}
        </li>
      ))}
    </ol>
  </nav>
);
