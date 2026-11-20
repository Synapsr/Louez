'use client'

import type { CustomerFieldDefinition, CustomerFieldValues } from '@louez/types'

import { CustomerFieldValue } from '@/components/dashboard/customers/customer-field-value'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'

import { useTranslations } from 'next-intl'
import { Mail, Phone, MapPin, Building2 } from 'lucide-react'
import { useState, type MouseEvent } from 'react'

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
import { Badge } from '@louez/ui'
import { DashboardPageEmptyState } from '@/components/dashboard/shared/dashboard-page-empty-state'
import { EmailContactPopover } from '@/components/dashboard/email-contact-popover'
import { PhoneContactPopover } from '@/components/dashboard/phone-contact-popover'
import { useFormatLocale } from '@/hooks/use-format-locale'
import { useFormatMoney } from '@/hooks/use-format-money'
import { CustomerRowMenu, type CustomerLinkProps } from './customer-row-menu'
import { CustomersMobileList } from './customers-mobile-list'
import { DeleteCustomerDialog } from './delete-customer-dialog'
import { getCustomerListName } from './util.customer-list'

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
  const { dateFns: dateLocale } = useFormatLocale()
  const formatMoney = useFormatMoney()
  const router = useRouter()
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)

  // The whole row opens the record, like the reservations table; the name
  // stays a real link (new tab, keyboard), the contact and menu cells keep
  // their own clicks.
  const openCustomer = (customer: (typeof customers)[number]) => {
    if (readOnly || onOpenCustomer) onOpenCustomer?.(customer)
    else router.push(getCustomerHref?.(customer) ?? `/dashboard/customers/${customer.id}`)
  }

  const getLinkProps = (customer: Customer): CustomerLinkProps => ({
    href: getCustomerHref?.(customer) ?? (readOnly ? '#' : `/dashboard/customers/${customer.id}`),
    prefetch: readOnly || onOpenCustomer ? false : undefined,
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      event.stopPropagation()
      if (readOnly || onOpenCustomer) {
        event.preventDefault()
        onOpenCustomer?.(customer)
      }
    },
  })

  const askDelete = (customer: Customer) => {
    if (readOnly) return
    setDeleteTarget(customer)
    setDeleteOpen(true)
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
      <div className="hidden rounded-lg border sm:block">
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
                          {...getLinkProps(customer)}
                          data-customer-link={customer.id}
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
                        {...getLinkProps(customer)}
                        data-customer-link={customer.id}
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
                        <PhoneContactPopover
                          disabled={readOnly}
                          phone={customer.phone}
                          className="text-foreground"
                        />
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
                  {formatMoney(Number.parseFloat(customer.totalSpent))}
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
                  <CustomerRowMenu
                    customerId={customer.id}
                    reservationCount={customer.reservationCount}
                    linkProps={getLinkProps(customer)}
                    readOnly={readOnly}
                    onDelete={() => askDelete(customer)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="sm:hidden">
        <CustomersMobileList
          customers={customers}
          readOnly={readOnly}
          getLinkProps={getLinkProps}
          onDelete={askDelete}
        />
      </div>

      {deleteTarget && (
        <DeleteCustomerDialog
          customer={{
            id: deleteTarget.id,
            displayName: getCustomerListName(deleteTarget),
            reservationCount: deleteTarget.reservationCount,
          }}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
        />
      )}
    </>
  )
}
