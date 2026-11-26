'use client';

import { useMemo, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  FolderOpen,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogPanel,
  AlertDialogTitle,
  Button,
  Drawer,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Label,
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
  Textarea,
  toastManager,
} from '@louez/ui';

import { DashboardIconTile } from '@/components/dashboard/shared/dashboard-icon-tile';
import { SearchInput } from '@/components/ui/search-input';
import {
  ImageUploadValidationError,
  useImageUpload,
} from '@/hooks/use-image-upload';
import { useLeaveGuard } from '@/hooks/use-leave-guard';
import { apiErrorKey } from '@/lib/orpc/errors';
import { orpc } from '@/lib/orpc/react';
import { categoriesQueries } from '@/lib/queries/categories.queries';

import { CategoryImageControl } from './category-image-control';

const KEEP_EXISTING_CATEGORIES_VALUE = '__keep_existing_categories__';

export interface CategoryManagerItem {
  id: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  productCount?: number;
}

/** What the drawer shows: the list, or the form of one category in its place. */
type CategoryForm =
  | { mode: 'create' }
  | { mode: 'edit'; category: CategoryManagerItem };

/** One category's action, picked outside the drawer (the products filter's ⋯). */
export interface CategoryManagerAction {
  action: 'edit' | 'delete';
  categoryId: string;
}

interface CategoryManagerDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCategoryDeleted?: (categoryId: string) => void;
  /**
   * Opens the drawer on that category's form or delete confirmation instead of
   * the list; once the action is done or cancelled, the drawer closes again.
   */
  startWith?: CategoryManagerAction | null;
}

/**
 * The store's categories in a side drawer. Creating or editing one replaces
 * the list with its form inside the same drawer (no dialog on top of it);
 * « Catégories », Cancel and Escape lead back to the list.
 */
export const CategoryManagerDrawer = ({
  open,
  onOpenChange,
  onCategoryDeleted,
  startWith = null,
}: CategoryManagerDrawerProps) => {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const categoryFiles = useImageUpload('category');
  const categoriesQuery = useQuery(categoriesQueries.list());
  const categories: CategoryManagerItem[] = categoriesQuery.data?.items ?? [];

  const [search, setSearch] = useState('');
  const [form, setForm] = useState<CategoryForm | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [categoryToDelete, setCategoryToDelete] =
    useState<CategoryManagerItem | null>(null);
  const [replacementCategoryId, setReplacementCategoryId] = useState(
    KEEP_EXISTING_CATEGORIES_VALUE,
  );
  /** Opened for one category's action: finishing it closes the drawer. */
  const [isSingleAction, setIsSingleAction] = useState(false);
  // Set when « Créer » / Enter meets a name too short to save: said under the field.
  const [showNameError, setShowNameError] = useState(false);

  /** The image the category had before this form: it is not ours to delete. */
  const savedImageUrl = form?.mode === 'edit' ? form.category.imageUrl : null;

  // A typed name or description is asked about before the form is left.
  const isFormDirty =
    form !== null &&
    (name !== (form.mode === 'edit' ? form.category.name : '') ||
      description !== (form.mode === 'edit' ? (form.category.description ?? '') : ''));
  const { guard, dialog: leaveDialog } = useLeaveGuard(isFormDirty);

  const invalidateCategories = () =>
    queryClient.invalidateQueries({
      queryKey: orpc.dashboard.categories.key(),
    });

  // The API's translation key for the error, or the generic message.
  const errorTitle = (error: unknown) => {
    const key = apiErrorKey(error);
    return key && t.has(`errors.${key}`)
      ? t(`errors.${key}`)
      : t('errors.generic');
  };

  const createMutation = useMutation(
    orpc.dashboard.categories.create.mutationOptions(),
  );
  const updateMutation = useMutation(
    orpc.dashboard.categories.update.mutationOptions(),
  );
  const deleteMutation = useMutation(
    orpc.dashboard.categories.delete.mutationOptions(),
  );
  const isMutating =
    createMutation.isPending ||
    updateMutation.isPending ||
    deleteMutation.isPending ||
    categoryFiles.isUploading;

  const deleteUploadedImage = (url: string) => {
    void categoryFiles.deleteImage(url).catch(() => undefined);
  };

  const openForm = (next: CategoryForm) => {
    setForm(next);
    setName(next.mode === 'edit' ? next.category.name : '');
    setDescription(next.mode === 'edit' ? (next.category.description ?? '') : '');
    setImageUrl(next.mode === 'edit' ? (next.category.imageUrl ?? null) : null);
    setShowNameError(false);
  };

  /** Back to the list, dropping an image uploaded by this form. */
  const closeForm = () => {
    if (imageUrl && imageUrl !== savedImageUrl) deleteUploadedImage(imageUrl);
    setForm(null);
    setName('');
    setDescription('');
    setImageUrl(null);
  };

  const [openedWith, setOpenedWith] = useState<CategoryManagerAction | null>(null);
  const pending = open ? startWith : null;
  if (pending !== openedWith) {
    setOpenedWith(pending);
    const category = pending && categories.find((item) => item.id === pending.categoryId);
    if (pending && category) {
      setIsSingleAction(true);
      if (pending.action === 'edit') openForm({ mode: 'edit', category });
      else openDeleteDialog(category);
    } else if (!open) {
      setIsSingleAction(false);
    }
  }

  /** Cancel or done: back to the list, or out of the drawer after a single action. */
  const finishForm = () =>
    guard(() => {
      closeForm();
      if (isSingleAction) onOpenChange(false);
    });

  const handleOpenChange = (next: boolean, details: { reason: string }) => {
    if (!next && form) {
      if (categoryFiles.isUploading) return;
      guard(() => {
        closeForm();
        // Escape steps back to the list; the close button leaves the drawer.
        if (details.reason !== 'escape-key') onOpenChange(false);
      });
      return;
    }
    onOpenChange(next);
  };

  const handleImageUpload = async (file: File) => {
    try {
      const uploaded = await categoryFiles.uploadImage(file);
      if (imageUrl && imageUrl !== savedImageUrl) deleteUploadedImage(imageUrl);
      setImageUrl(uploaded.url);
    } catch (error) {
      toastManager.add({
        title:
          error instanceof ImageUploadValidationError
            ? t('errors.invalidData')
            : t('errors.generic'),
        type: 'error',
      });
    }
  };

  const removeImage = () => {
    if (imageUrl && imageUrl !== savedImageUrl) deleteUploadedImage(imageUrl);
    setImageUrl(null);
  };

  const filteredCategories = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    if (!normalizedSearch) return categories;
    return categories.filter((category) =>
      category.name.toLocaleLowerCase().includes(normalizedSearch),
    );
  }, [categories, search]);

  const handleSubmit = async () => {
    const trimmedName = name.trim();
    const trimmedDescription = description.trim() || null;
    if (!form) return;
    if (trimmedName.length < 2) {
      setShowNameError(true);
      return;
    }

    try {
      if (form.mode === 'create') {
        const created = await createMutation.mutateAsync({
          name: trimmedName,
          description: trimmedDescription,
          imageUrl,
        });
        if (imageUrl && created.imageUrl !== imageUrl) deleteUploadedImage(imageUrl);
      } else {
        const updated = await updateMutation.mutateAsync({
          id: form.category.id,
          name: trimmedName,
          description: trimmedDescription,
          imageUrl,
        });
        if (savedImageUrl && savedImageUrl !== updated.imageUrl) {
          deleteUploadedImage(savedImageUrl);
        }
      }
      await invalidateCategories();
      toastManager.add({
        title: t(
          form.mode === 'create'
            ? 'categories.categoryCreated'
            : 'categories.categoryUpdated',
        ),
        type: 'success',
      });
      // Saved: the image now belongs to the category, back to the list.
      setForm(null);
      setName('');
      setDescription('');
      setImageUrl(null);
      if (isSingleAction) onOpenChange(false);
    } catch (error) {
      toastManager.add({ title: errorTitle(error), type: 'error' });
    }
  };

  const handleDelete = async () => {
    if (!categoryToDelete) return;

    try {
      const deleted = await deleteMutation.mutateAsync({
        id: categoryToDelete.id,
        replacementCategoryId:
          replacementCategoryId === KEEP_EXISTING_CATEGORIES_VALUE
            ? null
            : replacementCategoryId,
      });
      await invalidateCategories();
      if (categoryToDelete.imageUrl) {
        deleteUploadedImage(categoryToDelete.imageUrl);
      }
      onCategoryDeleted?.(deleted.id);
      setCategoryToDelete(null);
      if (isSingleAction) onOpenChange(false);
      setReplacementCategoryId(KEEP_EXISTING_CATEGORIES_VALUE);
      toastManager.add({
        title: t('categories.categoryDeleted'),
        type: 'success',
      });
    } catch (error) {
      toastManager.add({ title: errorTitle(error), type: 'error' });
    }
  };

  function openDeleteDialog(category: CategoryManagerItem) {
    setCategoryToDelete(category);
    setReplacementCategoryId(KEEP_EXISTING_CATEGORIES_VALUE);
  }

  const list = (
    <>
      <DrawerHeader>
        <DrawerTitle>{t('categories.title')}</DrawerTitle>
        <DrawerDescription>{t('categories.description')}</DrawerDescription>
      </DrawerHeader>
      <DrawerPanel>
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {/* No "/" shortcut: the page behind keeps its own search's. */}
            <SearchInput
              enableShortcut={false}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onClear={() => setSearch('')}
              clearLabel={t('dashboard.products.clearSearch')}
              placeholder={t('categories.searchPlaceholder')}
              aria-label={t('categories.searchPlaceholder')}
              groupClassName="flex-1"
            />
            <Button type="button" onClick={() => openForm({ mode: 'create' })}>
              <Plus className="size-4" />
              {t('categories.newCategory')}
            </Button>
          </div>

          <div className="overflow-hidden rounded-xl border">
            <div className="bg-muted/40 flex items-center justify-between border-b px-4 py-3">
              <p className="text-sm font-medium">
                {t('categories.totalCount', { count: categories.length })}
              </p>
              {categoriesQuery.isFetching && (
                <Loader2 className="text-muted-foreground size-4 animate-spin" />
              )}
            </div>

            {categoriesQuery.isLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="text-muted-foreground size-5 animate-spin" />
              </div>
            ) : filteredCategories.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-12 text-center">
                <FolderOpen className="text-muted-foreground size-10" />
                <p className="mt-3 font-medium">
                  {categories.length === 0
                    ? t('categories.noCategories')
                    : t('categories.noSearchResults')}
                </p>
                {categories.length === 0 ? (
                  <p className="text-muted-foreground mt-1 max-w-sm text-sm">
                    {t('categories.emptyDescription')}
                  </p>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-4 max-sm:h-11"
                    onClick={() => setSearch('')}
                  >
                    {t('dashboard.products.clearSearch')}
                  </Button>
                )}
              </div>
            ) : (
              <div className="divide-y">
                {filteredCategories.map((category) => (
                  <div
                    key={category.id}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {category.imageUrl ? (
                        <img
                          src={category.imageUrl}
                          alt=""
                          className="size-10 shrink-0 rounded-lg border object-cover"
                        />
                      ) : (
                        <DashboardIconTile icon={FolderOpen} />
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-medium">{category.name}</p>
                        <p className="text-muted-foreground text-sm">
                          {t('categories.productCount', {
                            count: category.productCount ?? 0,
                          })}
                        </p>
                      </div>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t('categories.actionsFor', {
                              name: category.name,
                            })}
                          />
                        }
                      >
                        <MoreHorizontal className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={() => openForm({ mode: 'edit', category })}
                        >
                          <Pencil className="size-4" />
                          {t('common.edit')}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() => openDeleteDialog(category)}
                        >
                          <Trash2 className="size-4" />
                          {t('common.delete')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DrawerPanel>
    </>
  );

  const formView = form && (
    <>
      <DrawerHeader>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ms-2 self-start text-muted-foreground max-sm:h-11"
          onClick={() => guard(closeForm)}
          disabled={categoryFiles.isUploading}
        >
          <ChevronLeft className="size-4" />
          {t('categories.title')}
        </Button>
        <DrawerTitle>
          {t(form.mode === 'create' ? 'categories.newCategory' : 'categories.editCategory')}
        </DrawerTitle>
        <DrawerDescription>
          {t(
            form.mode === 'create'
              ? 'categories.newCategoryDescription'
              : 'categories.editCategoryDescription',
          )}
        </DrawerDescription>
      </DrawerHeader>
      <DrawerPanel>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="category-name">{t('categories.name')}</Label>
            <Input
              id="category-name"
              autoFocus
              placeholder={t('categories.namePlaceholder')}
              value={name}
              aria-invalid={showNameError || undefined}
              aria-describedby={showNameError ? 'category-name-error' : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setShowNameError(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void handleSubmit();
                }
              }}
            />
            {showNameError && (
              <p id="category-name-error" className="text-destructive text-sm">
                {t('validation.minLength', { min: 2 })}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="category-description">
              {t('categories.categoryDescription')}
            </Label>
            <Textarea
              id="category-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
            />
          </div>
          <CategoryImageControl
            imageUrl={imageUrl}
            label={t('categories.image')}
            uploadLabel={t(imageUrl ? 'categories.changeImage' : 'categories.addImage')}
            removeLabel={t('categories.removeImage')}
            isUploading={categoryFiles.isUploading}
            onFileSelected={handleImageUpload}
            onRemove={removeImage}
          />
        </div>
      </DrawerPanel>
      <DrawerFooter>
        <Button
          type="button"
          variant="outline"
          onClick={finishForm}
          disabled={categoryFiles.isUploading}
        >
          {t('common.cancel')}
        </Button>
        <Button
          type="button"
          onClick={() => void handleSubmit()}
          isPending={createMutation.isPending || updateMutation.isPending}
          disabled={isMutating}
        >
          {t(form.mode === 'create' ? 'common.create' : 'common.save')}
        </Button>
      </DrawerFooter>
    </>
  );

  const replacementItems = [
    {
      value: KEEP_EXISTING_CATEGORIES_VALUE,
      label: t('categories.deleteConfirm.keepExisting'),
    },
    ...categories
      .filter((category) => category.id !== categoryToDelete?.id)
      .map((category) => ({ value: category.id, label: category.name })),
  ];

  const deleteDialog = (
    <AlertDialog
      open={categoryToDelete !== null}
      onOpenChange={(isOpen) => {
        if (isOpen) return;
        setCategoryToDelete(null);
        if (isSingleAction) onOpenChange(false);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogIcon tone="destructive">
            <Trash2 />
          </AlertDialogIcon>
          <AlertDialogTitle>
            {t('categories.deleteConfirm.title')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('categories.deleteConfirm.descriptionWithName', {
              name: categoryToDelete?.name ?? '',
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {categoryToDelete && (categoryToDelete.productCount ?? 0) > 0 && (
          // The dialog's body slot: its padding, like the header and footer.
          <AlertDialogPanel className="space-y-3">
            <p className="text-muted-foreground text-sm">
              {t('categories.deleteConfirm.productsWarning', {
                count: categoryToDelete.productCount ?? 0,
              })}
            </p>
            <div className="space-y-2">
              <p className="text-sm font-medium">
                {t('categories.deleteConfirm.reassignLabel')}
              </p>
              {/* `items` maps the value to its label: without it the
                  trigger showed the raw keep-existing value. */}
              <Select
                items={replacementItems}
                value={replacementCategoryId}
                onValueChange={(value) => {
                  if (value !== null) setReplacementCategoryId(value);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {replacementItems.map((item) => (
                    <SelectItem key={item.value} value={item.value} label={item.label}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          </AlertDialogPanel>
        )}

        <AlertDialogFooter variant="stacked">
          <AlertDialogClose
            render={<Button type="button" variant="ghost" size="lg" />}
          >
            {t('common.cancel')}
          </AlertDialogClose>
          <Button
            type="button"
            variant="destructive"
            size="xl"
            onClick={() => void handleDelete()}
            isPending={deleteMutation.isPending}
            disabled={isMutating}
          >
            {t('common.delete')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  // Deleting from the products filter's ⋯: the confirmation on its own, the
  // drawer's list never shows behind it.
  const isSingleDelete = isSingleAction && openedWith?.action === 'delete';

  return (
    <>
      <Drawer
        position="right"
        open={open && !isSingleDelete}
        onOpenChange={handleOpenChange}
      >
        <DrawerPopup variant="inset" showCloseButton>
          {formView || list}
          {/* Inside the popup: the question stacks over the drawer, and a click
              on it is not an outside click closing the drawer. */}
          {leaveDialog}
          {!isSingleDelete && deleteDialog}
        </DrawerPopup>
      </Drawer>
      {isSingleDelete && deleteDialog}
    </>
  );
};
