"use client";

import { useRef, useState } from "react";

import Image from "next/image";

import { Button, MediaLightbox } from "@louez/ui";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@louez/ui/components/carousel";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";
import { FIXTURE_PHOTOS, type FixturePhoto } from "./design-system.fixtures";

// The example photos are 4:3.
const PHOTO_ASPECT_RATIO = 4 / 3;
const getPhotoAspectRatio = () => PHOTO_ASPECT_RATIO;

export const MediaDemo = () => {
  const thumbnailsRef = useRef<(HTMLButtonElement | null)[]>([]);
  // Mounted only while shown: the lightbox makes the rest of the page inert.
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  // Read once on mount by the lightbox: set before opening it.
  const [isLightboxModal, setIsLightboxModal] = useState(true);

  return (
    <DesignSystemGroup
      id="composants-medias"
      title="Carousel, MediaLightbox"
      note="Les photos d'un produit : le carrousel de la boutique, la visionneuse du back-office. modal={false} (les démos) ne piège pas le focus et laisse la page vivante pour le clavier et les lecteurs d'écran."
    >
      <DesignSystemSpecimen label="Carousel" className="block px-[calc(var(--space-xxl)*2)]">
        <Carousel opts={{ align: "start", loop: true }}>
          <CarouselContent>
            {FIXTURE_PHOTOS.map((photo, index) => (
              <CarouselItem key={photo.id} className="basis-full sm:basis-1/2">
                <div className="bg-photo-ground relative aspect-[4/3] overflow-hidden corner-l">
                  <Image
                    src={photo.src}
                    alt={photo.alt}
                    fill
                    sizes="320px"
                    loading={index === 0 ? "eager" : "lazy"}
                    className="object-cover"
                  />
                </div>
              </CarouselItem>
            ))}
          </CarouselContent>
          <CarouselPrevious />
          <CarouselNext />
        </Carousel>
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label='Carousel orientation="vertical"'
        className="block py-[calc(var(--space-xxl)*2)]"
      >
        <Carousel orientation="vertical" opts={{ align: "start" }} className="mx-auto max-w-xs">
          <CarouselContent className="h-64">
            {FIXTURE_PHOTOS.map((photo) => (
              <CarouselItem key={photo.id} className="basis-full">
                {/* A fixed height: next/image fill needs one before the slide is laid out. */}
                <div className="bg-photo-ground relative h-60 overflow-hidden corner-l">
                  <Image
                    src={photo.src}
                    alt={photo.alt}
                    fill
                    sizes="320px"
                    className="object-cover"
                  />
                </div>
              </CarouselItem>
            ))}
          </CarouselContent>
          <CarouselPrevious />
          <CarouselNext />
        </Carousel>
      </DesignSystemSpecimen>

      <DesignSystemSpecimen label="MediaLightbox : cliquez une vignette ; le dernier bouton l'ouvre en modal={false}">
        {FIXTURE_PHOTOS.map((photo, index) => (
          <button
            key={photo.id}
            ref={(element) => {
              thumbnailsRef.current[index] = element;
            }}
            type="button"
            aria-label={`Agrandir ${photo.alt}`}
            onClick={() => {
              setIsLightboxModal(true);
              setLightboxIndex(index);
              setIsLightboxOpen(true);
            }}
            className="bg-photo-ground focus-visible:ring-ring relative size-24 overflow-hidden corner-m outline-none focus-visible:ring-2"
          >
            <Image src={photo.src} alt="" fill sizes="96px" className="object-cover" />
          </button>
        ))}
        <Button
          variant="outline"
          onClick={() => {
            setIsLightboxModal(false);
            setLightboxIndex(0);
            setIsLightboxOpen(true);
          }}
        >
          Ouvrir sans modalité
        </Button>
        {lightboxIndex !== null && (
          <MediaLightbox<FixturePhoto>
            items={FIXTURE_PHOTOS}
            initialIndex={lightboxIndex}
            open={isLightboxOpen}
            modal={isLightboxModal}
            getItemKey={(photo) => photo.id}
            getAspectRatio={getPhotoAspectRatio}
            resolveSource={(index) => thumbnailsRef.current[index] ?? null}
            onOpenChange={(open) => {
              if (!open) setIsLightboxOpen(false);
            }}
            onClosed={() => setLightboxIndex(null)}
            labels={{
              dialog: "Photos du produit",
              close: "Fermer",
              previous: "Précédente",
              next: "Suivante",
            }}
            renderItem={({ item }) => (
              <Image
                src={item.src}
                alt={item.alt}
                fill
                sizes="92vw"
                draggable={false}
                className="object-contain"
              />
            )}
          />
        )}
      </DesignSystemSpecimen>
    </DesignSystemGroup>
  );
};
