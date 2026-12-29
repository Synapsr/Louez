"use client";

import { useControlsDisabled } from "@louez/ui";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  Link as LinkIcon,
  Undo,
  Redo,
  Heading1,
  Heading2,
  Heading3,
  Quote,
  Minus,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@louez/utils";
import {
  Button,
  Toggle,
  Popover,
  PopoverContent,
  PopoverTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ScrollArea,
} from "@louez/ui";
import { useState, useCallback, useEffect, useRef } from "react";

import { LinkBubbleMenu } from "@/components/ui/rich-text-link-bubble-menu";
import { LinkForm, type LinkFormValue } from "@/components/ui/rich-text-link-form";
import { getModKeyLabel, pasteLink, shouldAutoLink } from "@/lib/util.rich-text-links";

/**
 * `full` is the document editor (headings, lists, quotes, rules). `inline`
 * is for a line or two of text that only takes emphasis and links: a
 * tagline, a short intro.
 */
type RichTextEditorVariant = "full" | "inline";

interface RichTextEditorProps {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  variant?: RichTextEditorVariant;
  /** Id of the visible label naming the editing area (screen readers). */
  ariaLabelledBy?: string;
  /** Accessible name when no visible label sits next to the editor. */
  ariaLabel?: string;
  /** Marks the editing area invalid; its error is drawn by the caller. */
  ariaInvalid?: boolean;
}

const toolbarSkeletonGroups = [
  { key: "formatting", buttons: ["bold", "italic"] },
  { key: "lists", buttons: ["bullet", "ordered"] },
  { key: "blocks", buttons: ["quote", "separator"] },
  { key: "links", buttons: ["link"] },
] as const;

const INLINE_SKELETON_GROUPS = new Set<(typeof toolbarSkeletonGroups)[number]["key"]>([
  "formatting",
  "links",
]);

const CONTENT_MIN_HEIGHT: Record<RichTextEditorVariant, string> = {
  full: "min-h-[120px]",
  inline: "min-h-14",
};

export const RichTextEditor = ({
  value = "",
  onChange,
  placeholder,
  className,
  disabled: disabledProp = false,
  variant = "full",
  ariaLabelledBy,
  ariaLabel,
  ariaInvalid,
}: RichTextEditorProps) => {
  const controlsDisabled = useControlsDisabled();
  const disabled = controlsDisabled || disabledProp;
  const t = useTranslations("common.richTextEditor");
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkEditing, setLinkEditing] = useState(false);
  /** Read by ProseMirror handlers created once, so they see the latest closure. */
  const openLinkEditorRef = useRef<() => void>(() => {});
  const inline = variant === "inline";

  const actualPlaceholder = placeholder || t("placeholder");
  // Read through a ref: the editor is created once, and a placeholder that
  // changes later (a locale's messages arriving, another mode) must still show.
  const placeholderRef = useRef(actualPlaceholder);
  placeholderRef.current = actualPlaceholder;
  const containerClassName = cn(
    "relative w-full min-w-0 max-w-full overflow-x-clip",
    "corner-m edge-s",
    "border-input bg-background",
    "focus-within:ring-ring focus-within:ring-2 focus-within:ring-offset-2",
    disabled && "opacity-50",
    className,
  );

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // The inline variant keeps paragraphs and marks only: no block
        // structure can be typed or pasted into a one-line field.
        heading: inline ? false : { levels: [1, 2, 3] },
        bulletList: inline ? false : undefined,
        orderedList: inline ? false : undefined,
        listItem: inline ? false : undefined,
        blockquote: inline ? false : undefined,
        horizontalRule: inline ? false : undefined,
        codeBlock: false,
        code: false,
        // Handled below: the built-in Link extension is configured on its own.
        link: false,
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        linkOnPaste: false,
        defaultProtocol: "https",
        shouldAutoLink,
        HTMLAttributes: {
          class: "text-primary underline underline-offset-2",
        },
      }),
      Placeholder.configure({
        placeholder: () => placeholderRef.current,
        emptyEditorClass: "is-editor-empty",
      }),
    ],
    content: value,
    editable: !disabled,
    immediatelyRender: false,
    // The toolbar and the link bubble read the selection on every render.
    shouldRerenderOnTransaction: true,
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      // Return empty string if only contains empty paragraph
      const isEmpty = html === "<p></p>" || html === "";
      onChange?.(isEmpty ? "" : html);
    },
    editorProps: {
      attributes: {
        // The editable area is a role="textbox" with no name of its own (audit AA 2026-11-30).
        ...(ariaLabelledBy ? { "aria-labelledby": ariaLabelledBy } : {}),
        ...(ariaLabel ? { "aria-label": ariaLabel } : {}),
        ...(ariaInvalid ? { "aria-invalid": "true" } : {}),
        class: cn(
          "prose prose-sm dark:prose-invert max-w-none",
          CONTENT_MIN_HEIGHT[variant],
          "w-full corner-s bg-transparent px-l py-m",
          "focus:outline-none",
          "[overflow-wrap:anywhere] [&_*]:min-w-0",
          "prose-p:my-m prose-ul:my-m prose-ol:my-m",
          "prose-li:my-zero",
          "prose-h1:text-body-xxl prose-h1:font-heavy prose-h1:mt-xl prose-h1:mb-m",
          "prose-h2:text-body-xl prose-h2:font-heavy prose-h2:mt-l prose-h2:mb-m",
          "prose-h3:text-body-l prose-h3:font-medium prose-h3:mt-m prose-h3:mb-xs",
          "prose-blockquote:edge-l-l prose-blockquote:border-primary/50 prose-blockquote:pl-xl prose-blockquote:italic",
          "prose-a:break-all",
          disabled && "opacity-50 cursor-not-allowed",
        ),
      },
      handleKeyDown: (_view, event) => {
        // Mod+K opens the link editor, and must not reach the dashboard's
        // command palette, which listens on the document for the same keys.
        if (
          (event.metaKey || event.ctrlKey) &&
          !event.shiftKey &&
          !event.altKey &&
          event.key.toLowerCase() === "k"
        ) {
          event.preventDefault();
          event.stopPropagation();
          openLinkEditorRef.current();
          return true;
        }
        return false;
      },
      handlePaste: (view, event) => (view.editable ? pasteLink(view, event) : false),
      handleClick: (_view, _pos, event) => {
        // Mod+click follows the link, as in most editors; a plain click
        // places the caret and lets the bubble show the address.
        if (!(event.metaKey || event.ctrlKey)) return false;
        const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
        if (!(anchor instanceof HTMLAnchorElement)) return false;
        window.open(anchor.href, "_blank", "noopener,noreferrer");
        return true;
      },
    },
  });

  // A new placeholder redraws the empty editor's decoration (it is only
  // recomputed on a transaction).
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr);
  }, [editor, actualPlaceholder]);

  // Sync external value changes, silently: a sync is not an edit, so it must
  // not call onChange (the server writes `<br />` where Tiptap writes `<br>`,
  // and an untouched form would turn dirty).
  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);

  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [value, editor]);

  const openLinkEditor = useCallback(() => {
    if (!editor || disabled) return;
    if (editor.isActive("link")) {
      // Already a link: edit it where it is, in the bubble under the text.
      editor.chain().focus().extendMarkRange("link").run();
      setLinkEditing(true);
      return;
    }
    setLinkPopoverOpen(true);
  }, [editor, disabled]);

  useEffect(() => {
    openLinkEditorRef.current = openLinkEditor;
  }, [openLinkEditor]);

  const closeLinkEditors = useCallback(() => {
    setLinkPopoverOpen(false);
    setLinkEditing(false);
    editor?.commands.focus();
  }, [editor]);

  const applyLink = useCallback(
    ({ href, text }: LinkFormValue) => {
      if (!editor) return;
      const chain = editor.chain().focus();
      if (text !== undefined) {
        chain
          .insertContent({ type: "text", text, marks: [{ type: "link", attrs: { href } }] })
          .unsetMark("link")
          .run();
      } else {
        chain.extendMarkRange("link").setLink({ href }).run();
      }
      setLinkPopoverOpen(false);
      setLinkEditing(false);
    },
    [editor],
  );

  const removeLink = useCallback(() => {
    editor?.chain().focus().extendMarkRange("link").unsetLink().run();
    setLinkPopoverOpen(false);
    setLinkEditing(false);
  }, [editor]);

  if (!editor) {
    const skeletonGroups = toolbarSkeletonGroups.filter(
      (group) => !inline || INLINE_SKELETON_GROUPS.has(group.key),
    );

    return (
      <div className={containerClassName} data-slot="rich-text-editor" aria-hidden="true">
        <ScrollArea scrollFade className="h-auto w-full min-w-0 edge-b-s">
          <div className="flex w-full flex-wrap items-center gap-xs p-xs">
            {inline ? null : (
              <div className="border-border flex shrink-0 items-center edge-r-s pr-m">
                <div className="bg-muted h-9 w-14 corner-m sm:h-8" />
              </div>
            )}
            {skeletonGroups.map(({ key, buttons }) => (
              <div
                key={key}
                className={cn(
                  "flex shrink-0 items-center gap-xs",
                  key !== "links" && "border-border edge-r-s pr-m",
                )}
              >
                {buttons.map((button) => (
                  <div key={button} className="bg-muted size-9 corner-m sm:size-8" />
                ))}
              </div>
            ))}
            <div
              className={cn(
                "flex shrink-0 items-center gap-xs",
                "ml-auto edge-l-s pl-m",
                "border-border",
              )}
            >
              <div className="bg-muted size-9 corner-m sm:size-8" />
              <div className="bg-muted size-9 corner-m sm:size-8" />
            </div>
          </div>
        </ScrollArea>
        <div className={CONTENT_MIN_HEIGHT[variant]} />
      </div>
    );
  }

  const isOnLink = editor.isActive("link");
  const hasSelection = !editor.state.selection.empty;
  const headingLabel = editor.isActive("heading", { level: 1 })
    ? "H1"
    : editor.isActive("heading", { level: 2 })
      ? "H2"
      : editor.isActive("heading", { level: 3 })
        ? "H3"
        : t("text");

  return (
    <div className={containerClassName} data-slot="rich-text-editor">
      {/* Toolbar: it wraps whenever the column is too narrow (a phone, the
          online store panel), so no tool hides past the edge or scrolls. */}
      <ScrollArea scrollFade className="h-auto w-full min-w-0 edge-b-s">
        <div className="flex w-full flex-wrap items-center gap-xs p-xs" role="toolbar">
          {inline ? null : (
            <div className="border-border flex shrink-0 items-center edge-r-s pr-m">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-9 min-w-14 px-m text-body-s sm:h-8"
                      disabled={disabled}
                      aria-label={t("heading")}
                    />
                  }
                >
                  {headingLabel}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem
                    onClick={() => editor.chain().focus().setParagraph().run()}
                    className={editor.isActive("paragraph") ? "bg-accent" : ""}
                  >
                    {t("normalText")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                    className={editor.isActive("heading", { level: 1 }) ? "bg-accent" : ""}
                  >
                    <Heading1 className="mr-m h-4 w-4" />
                    {t("heading1")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                    className={editor.isActive("heading", { level: 2 }) ? "bg-accent" : ""}
                  >
                    <Heading2 className="mr-m h-4 w-4" />
                    {t("heading2")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
                    className={editor.isActive("heading", { level: 3 }) ? "bg-accent" : ""}
                  >
                    <Heading3 className="mr-m h-4 w-4" />
                    {t("heading3")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}

          <div className="border-border flex shrink-0 items-center gap-xs edge-r-s pr-m">
            <Toggle
              pressed={editor.isActive("bold")}
              onPressedChange={() => editor.chain().focus().toggleBold().run()}
              disabled={disabled}
              aria-label={t("bold")}
            >
              <Bold className="h-4 w-4" />
            </Toggle>

            <Toggle
              pressed={editor.isActive("italic")}
              onPressedChange={() => editor.chain().focus().toggleItalic().run()}
              disabled={disabled}
              aria-label={t("italic")}
            >
              <Italic className="h-4 w-4" />
            </Toggle>
          </div>

          {inline ? null : (
            <>
              <div className="border-border flex shrink-0 items-center gap-xs edge-r-s pr-m">
                <Toggle
                  pressed={editor.isActive("bulletList")}
                  onPressedChange={() => editor.chain().focus().toggleBulletList().run()}
                  disabled={disabled}
                  aria-label={t("bulletList")}
                >
                  <List className="h-4 w-4" />
                </Toggle>

                <Toggle
                  pressed={editor.isActive("orderedList")}
                  onPressedChange={() => editor.chain().focus().toggleOrderedList().run()}
                  disabled={disabled}
                  aria-label={t("orderedList")}
                >
                  <ListOrdered className="h-4 w-4" />
                </Toggle>
              </div>

              <div className="border-border flex shrink-0 items-center gap-xs edge-r-s pr-m">
                <Toggle
                  pressed={editor.isActive("blockquote")}
                  onPressedChange={() => editor.chain().focus().toggleBlockquote().run()}
                  disabled={disabled}
                  aria-label={t("quote")}
                >
                  <Quote className="h-4 w-4" />
                </Toggle>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => editor.chain().focus().setHorizontalRule().run()}
                  disabled={disabled}
                  aria-label={t("separator")}
                  title={t("separator")}
                >
                  <Minus className="h-4 w-4" />
                </Button>
              </div>
            </>
          )}

          <div className="flex shrink-0 items-center gap-xs">
            <Popover
              open={linkPopoverOpen}
              onOpenChange={(open) => {
                if (open && editor.isActive("link")) {
                  // The bubble under the link takes over for an existing link.
                  openLinkEditor();
                  return;
                }
                setLinkPopoverOpen(open);
              }}
            >
              <PopoverTrigger
                render={
                  <Toggle
                    pressed={isOnLink}
                    disabled={disabled}
                    aria-label={isOnLink ? t("editLink") : t("addLink")}
                    title={`${isOnLink ? t("editLink") : t("addLink")} (${getModKeyLabel()}K)`}
                  />
                }
              >
                <LinkIcon className="h-4 w-4" />
              </PopoverTrigger>
              <PopoverContent className="w-[calc(100vw-2rem)] max-w-80 p-l" align="start">
                {linkPopoverOpen ? (
                  <LinkForm
                    withText={!hasSelection}
                    onSubmit={applyLink}
                    onCancel={closeLinkEditors}
                  />
                ) : null}
              </PopoverContent>
            </Popover>
          </div>

          <div
            className={cn(
              "flex shrink-0 items-center gap-xs",
              "ml-auto edge-l-s pl-m",
              "border-border",
            )}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => editor.chain().focus().undo().run()}
              disabled={disabled || !editor.can().undo()}
              aria-label={t("undo")}
            >
              <Undo className="h-4 w-4" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => editor.chain().focus().redo().run()}
              disabled={disabled || !editor.can().redo()}
              aria-label={t("redo")}
            >
              <Redo className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </ScrollArea>

      {/* Editor */}
      <EditorContent editor={editor} />

      <LinkBubbleMenu
        editor={editor}
        editing={linkEditing}
        onEdit={openLinkEditor}
        onSubmit={applyLink}
        onRemove={removeLink}
        onCancel={closeLinkEditors}
      />

      {/* Styles for placeholder */}
      <style>{`
        .ProseMirror p.is-editor-empty:first-child::before {
          content: attr(data-placeholder);
          float: left;
          color: var(--muted-foreground);
          pointer-events: none;
          height: 0;
        }
        .is-editor-empty::before {
          content: attr(data-placeholder);
          float: left;
          color: var(--muted-foreground);
          pointer-events: none;
          height: 0;
        }
      `}</style>
    </div>
  );
};
