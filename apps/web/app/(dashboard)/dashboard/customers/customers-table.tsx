'use client'

import type { CustomerFieldDefinition, CustomerFieldValues } from '@louez/types'

import { CustomerFieldValue } from '@/components/dashboard/customers/customer-field-value'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'

import { useTranslations } from 'next-intl'
import { MoreHorizontal, Mail, Phone, MapPin, Eye, Pencil, Trash2, Building2 } from 'lucide-react'
import { useState, useTransition } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { Button } from '@louez/ui'
import { CustomersGlassIcon, ReservationsGlassIcon, TeamGlassIcon } from '@louez/ui/icons/glass'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@louez/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@louez/ui'
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@louez/ui'
import { Badge } from '@louez/ui'
import { formatCurrency } from '@louez/utils'
import { DashboardPageEmptyState } from '@/components/dashboard/shared/dashboard-page-empty-state'
import { orpc } from '@/lib/orpc/react'
import { EmailContactPopover } from '@/components/dashboard/email-contact-popover'
import { PhoneContactPopover } from '@/components/dashboard/phone-contact-popover'
import { deleteCustomer } from './actions'
import { useFormatLocale } from '@/hooks/use-format-locale'

export interface Customer {
  id: string
  customerType: 'individual' | 'business'
  email: string
  firstName: string
  lastName: string
  companyName: string | null
  phone: string | null
  city: string | null
  createdAt: Date | string
  reservationCount: number
  totalSpent: string
  lastReservation: Date | string | null
  /** Values of the custom fields shown as columns; absent in the landing demos. */
  customFields?: CustomerFieldValues
}

interface CustomersTableProps {
  customers: Customer[]
  /** Custom fields the store chose to show as columns. */
  listFields?: CustomerFieldDefinition[]
  readOnly?: boolean
  onOpenCustomer?: (customer: Customer) => void
  getCustomerHref?: (customer: Customer) => string
}

export const CustomersTable = ({
  customers,
  listFields = [],
  readOnly = false,
  onOpenCustomer,
  getCustomerHref,
}: CustomersTableProps) => {
  const t = useTranslations('dashboard.customers')
  const { intl: formatLocale, dateFns: dateLocale } = useFormatLocale()
  const tCommon = useTranslations('common')
  const queryClient = useQueryClient()
  const router = useRouter()

  // The whole row opens the record, like the reservations table; the name
  // stays a real link (new tab, keyboard), the contact and menu cells keep
  // their own clicks.
  const openCustomer = (customer: (typeof customers)[number]) => {
    if (readOnly || onOpenCustomer) onOpenCustomer?.(customer)
    else router.push(getCustomerHref?.(customer) ?? `/dashboard/customers/${customer.id}`)
  }
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const handleDelete = () => {
    if (readOnly || !deleteId) return

    startTransition(async () => {
      const result = await deleteCustomer(deleteId)
      if (result.error) {
        alert(result.error)
      } else {
        await queryClient.invalidateQueries({
          queryKey: orpc.dashboard.customers.list.key(),
        })
      }
      setDeleteId(null)
    })
  }

  if (customers.length === 0) {
    return (
      <DashboardPageEmptyState
        illustration={{ main: CustomersGlassIcon, companions: [ReservationsGlassIcon, TeamGlassIcon] }}
        title={t('emptyState.title')}
        description={t('emptyState.description')}
        actions={
          <Button
            size="lg"
            variant="outline"
            disabled={readOnly}
            render={readOnly ? undefined : <Link href="/dashboard/customers/new?source=customers_page" />}
          >
            {t('addCustomer')}
          </Button>
        }
      />
    )
  }

  return (
    <>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('customer')}</TableHead>
              <TableHead>{t('contact')}</TableHead>
              {listFields.map((field) => (
                <TableHead key={field.id} className="hidden lg:table-cell">
                  {field.label}
                </TableHead>
              ))}
              <TableHead className="text-center">{t('totalReservations')}</TableHead>
              <TableHead className="text-right">{t('totalSpent')}</TableHead>
              <TableHead>{t('lastReservation')}</TableHead>
              <TableHead className="w-[50px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customers.map((customer) => (
              <TableRow
                key={customer.id}
                className="cursor-pointer"
                onClick={() => openCustomer(customer)}
              >
                <TableCell>
                  <div className="space-y-1">
                    {customer.customerType === 'business' && customer.companyName ? (
                      <>
                        <Link
                          href={getCustomerHref?.(customer) ?? (readOnly ? '#' : `/dashboard/customers/${customer.id}`)}
                          prefetch={readOnly || onOpenCustomer ? false : undefined}
                          data-customer-link={customer.id}
                          onClick={(event) => {
                            event.stopPropagation()
                            if (readOnly || onOpenCustomer) {
                              event.preventDefault()
                              onOpenCustomer?.(customer)
                            }
                          }}
                          className="font-medium hover:underline flex items-center gap-1.5"
                        >
                          <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                          {customer.companyName}
                        </Link>
                        <div className="text-sm text-muted-foreground">
                          {customer.firstName} {customer.lastName}
                        </div>
                      </>
                    ) : (
                      <Link
                        href={getCustomerHref?.(customer) ?? (readOnly ? '#' : `/dashboard/customers/${customer.id}`)}
                        prefetch={readOnly || onOpenCustomer ? false : undefined}
                        data-customer-link={customer.id}
                        onClick={(event) => {
                          event.stopPropagation()
                          if (readOnly || onOpenCustomer) {
                            event.preventDefault()
                            onOpenCustomer?.(customer)
                          }
                        }}
                        className="font-medium hover:underline"
                      >
                        {customer.firstName} {customer.lastName}
                      </Link>
                    )}
                    {customer.city && (
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <MapPin className="h-3 w-3" />
                        {customer.city}
                      </div>
                    )}
                  </div>
                </TableCell>
                <TableCell onClick={(event) => event.stopPropagation()} className="cursor-auto">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1 text-sm">
                      <Mail className="h-3 w-3 text-muted-foreground" />
                      <EmailContactPopover disabled={readOnly} email={customer.email} className="text-foreground" />
                    </div>
                    {customer.phone && (
                      <div className="flex items-center gap-1 text-sm">
                        <Phone className="h-3 w-3 text-muted-foreground" />
                        <PhoneContactPopover disabled={readOnly} phone={customer.phone} className="text-foreground" />
                      </div>
                    )}
                  </div>
                </TableCell>
                {listFields.map((field) => (
                  <TableCell key={field.id} className="hidden text-sm lg:table-cell">
                    {customer.customFields?.[field.id] ? (
                      <CustomerFieldValue
                        definition={field}
                        value={customer.customFields?.[field.id] ?? ''}
                      />
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                ))}
                <TableCell className="text-center">
                  <Badge variant="expired">{customer.reservationCount}</Badge>
                </TableCell>
                <TableCell className="text-right font-medium">
                  {formatCurrency(parseFloat(customer.totalSpent), 'EUR', formatLocale)}
                </TableCell>
                <TableCell>
                  {customer.lastReservation ? (
                    <span className="text-sm text-muted-foreground">
                      {format(new Date(customer.lastReservation), 'dd MMM yyyy', { locale: dateLocale })}
                    </span>
                  ) : (
                    <span className="text-sm text-muted-foreground">-</span>
                  )}
                </TableCell>
                <TableCell onClick={(event) => event.stopPropagation()} className="cursor-auto">
                  <DropdownMenu modal={!readOnly}>
                    <DropdownMenuTrigger disabled={readOnly} render={<Button variant="ghost" size="icon" />}>
                      <MoreHorizontal className="h-4 w-4" />
                      <span className="sr-only">{tCommon('actions')}</span>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" finalFocus={readOnly ? false : undefined}>
                      <DropdownMenuItem render={
                        <Link
                          href={getCustomerHref?.(customer) ?? (readOnly ? '#' : `/dashboard/customers/${customer.id}`)}
                          prefetch={readOnly || onOpenCustomer ? false : undefined}
                          onClick={(event) => {
                            event.stopPropagation()
                            if (readOnly || onOpenCustomer) {
                              event.preventDefault()
                              onOpenCustomer?.(customer)
                            }
                          }}
                        />
                      }>
                        <Eye className="mr-2 h-4 w-4" />
                        {t('viewDetails')}
                      </DropdownMenuItem>
                      <DropdownMenuItem disabled={readOnly} render={readOnly ? undefined : <Link href={`/dashboard/customers/${customer.id}/edit`} />}>
                        <Pencil className="mr-2 h-4 w-4" />
                        {tCommon('edit')}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onClick={() => setDeleteId(customer.id)}
                        disabled={readOnly || customer.reservationCount > 0}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        {tCommon('delete')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteConfirm.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('deleteConfirm.description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>{tCommon('cancel')}</AlertDialogClose>
            <AlertDialogClose
              render={<Button variant="destructive" />}
              onClick={handleDelete}
              disabled={isPending}
            >
              {isPending ? tCommon('loading') : tCommon('delete')}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
