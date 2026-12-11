'use client';

import { useEffect, useRef, useState } from 'react';

import { Database, Link2, Package, Receipt, Shield, Truck } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@louez/utils';

const SECTION_IDS = [
  'section-product',
  'section-pricing',
  'section-stock',
  'section-delivery',
  'section-accessories',
  'section-assurance',
] as const;

type SectionId = (typeof SECTION_IDS)[number];

export function ProductFormEditToc() {
  const t = useTranslations('dashboard.products.form');
  const [activeId, setActiveId] = useState<SectionId>(SECTION_IDS[0]);
  const [availableIds, setAvailableIds] = useState<SectionId[]>([]);
  const isManualScroll = useRef(false);

  const sections: { id: SectionId; label: string; icon: React.ReactNode }[] = [
    {
      id: 'section-product',
      label: t('productSection'),
      icon: <Package className="h-3.5 w-3.5" />,
    },
    {
      id: 'section-pricing',
      label: t('pricing'),
      icon: <Receipt className="h-3.5 w-3.5" />,
    },
    {
      id: 'section-stock',
      label: t('stock'),
      icon: <Database className="h-3.5 w-3.5" />,
    },
    {
      id: 'section-delivery',
      label: t('deliveryMode.title'),
      icon: <Truck className="h-3.5 w-3.5" />,
    },
    {
      id: 'section-accessories',
      label: t('accessories'),
      icon: <Link2 className="h-3.5 w-3.5" />,
    },
    {
      id: 'section-assurance',
      label: t('assurance.title'),
      icon: <Shield className="h-3.5 w-3.5" />,
    },
  ];

  useEffect(() => {
    const getAvailableElements = () =>
      SECTION_IDS.map((id) => document.getElementById(id)).filter(
        Boolean,
      ) as HTMLElement[];

    const syncAvailableIds = () => {
      const nextIds = getAvailableElements().map(
        (element) => element.id as SectionId,
      );
      setAvailableIds(nextIds);
      setActiveId((current) =>
        nextIds.includes(current) ? current : (nextIds[0] ?? SECTION_IDS[0]),
      );
      return nextIds;
    };

    let elements = getAvailableElements();
    syncAvailableIds();

    if (!elements.length) return;

    // Arriving on an anchor (the product page's link to the rates) lights its
    // section: the observer would otherwise keep the card above, whose foot
    // still shows at the top of the viewport.
    const hashId = window.location.hash.slice(1) as SectionId;
    let arrivalTimer: number | undefined;
    if (SECTION_IDS.includes(hashId)) {
      isManualScroll.current = true;
      setActiveId(hashId);
      arrivalTimer = window.setTimeout(() => {
        isManualScroll.current = false;
      }, 800);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (isManualScroll.current) return;

        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

        if (visible.length > 0) {
          setActiveId(visible[0].target.id as SectionId);
        }
      },
      { rootMargin: '-80px 0px -50% 0px', threshold: 0 },
    );

    elements.forEach((el) => observer.observe(el));

    const mutationObserver = new MutationObserver(() => {
      const nextElements = getAvailableElements();
      const nextElementIds = nextElements
        .map((element) => element.id)
        .join(',');
      const currentElementIds = elements.map((element) => element.id).join(',');
      if (nextElementIds === currentElementIds) return;

      elements.forEach((el) => observer.unobserve(el));
      elements = nextElements;
      elements.forEach((el) => observer.observe(el));
      syncAvailableIds();
    });

    // Activate last section when near the bottom of the page
    const handleScroll = () => {
      if (isManualScroll.current) return;
      const scrollBottom = window.innerHeight + window.scrollY;
      const docHeight = document.documentElement.scrollHeight;
      if (docHeight - scrollBottom < 100) {
        const lastId = syncAvailableIds().at(-1);
        if (lastId) setActiveId(lastId);
      }
    };

    mutationObserver.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.clearTimeout(arrivalTimer);
      observer.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  const scrollToSection = (id: SectionId) => {
    const el = document.getElementById(id);
    if (!el) return;

    isManualScroll.current = true;
    setActiveId(id);
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });

    // Re-enable IO-driven tracking after scroll settles
    const timer = setTimeout(() => {
      isManualScroll.current = false;
    }, 800);

    return () => clearTimeout(timer);
  };

  return (
    <nav
      className="sticky top-20 hidden w-48 shrink-0 self-start xl:block"
      aria-label="Form navigation"
    >
      <div>
        <ul className="border-border relative space-y-xxs edge-l-s">
          {sections
            .filter((section) => availableIds.includes(section.id))
            .map((section) => {
              const isActive = activeId === section.id;
              return (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToSection(section.id);
                    }}
                    className={cn(
                      'flex items-center gap-l',
                      '-ml-px edge-l-m py-m pr-m pl-xl',
                      'text-body-m',
                      'transition-all duration-200',
                      isActive
                        ? 'border-primary text-foreground font-medium'
                        : 'text-muted-foreground hover:text-foreground hover:border-muted-foreground/40 border-transparent',
                    )}
                  >
                    <span
                      className={cn(
                        'transition-colors duration-200',
                        isActive ? 'text-primary' : 'text-muted-foreground/85',
                      )}
                    >
                      {section.icon}
                    </span>
                    {section.label}
                  </a>
                </li>
              );
            })}
        </ul>
      </div>
    </nav>
  );
}
