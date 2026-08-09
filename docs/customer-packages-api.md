# Customer Packages API (F1)

Base path: `/api/businesses/:businessId/packages`

All endpoints require authentication and business membership. In F1, an owner, active staff member, or admin may sell packages and make manual adjustments. Money fields are integer kuruş. Dates returned by the API are ISO-8601 UTC instants; `startsOn` is an Istanbul calendar date.

Successful responses use `{ "success": true, "data": ..., "error": null, "message": null }`.

## Enums

- `PackageStaffScope`: `ALL`, `SELECTED`
- `CustomerPackageStatus`: `ACTIVE`, `EXHAUSTED`, `EXPIRED`, `FROZEN`, `CANCELLED`, `REFUNDED`
- `AppointmentPackageUsageStatus`: `RESERVED`, `CONSUMED`, `RELEASED`
- `CheckoutPaymentMethod`: `CASH`, `CARD`, `ONLINE`, `OTHER`
- `PackageLedgerType`: `PACKAGE_SALE`, `SESSION_RESERVED`, `SESSION_CONSUMED`, `RESERVATION_RELEASED`, `MANUAL_DEBIT`, `MANUAL_CREDIT`, `FROZEN`, `UNFROZEN`, `EXTENDED`, `CANCELLED`, `FULL_REFUND`, `PARTIAL_REFUND`

## Templates

### `GET /templates`

Lists templates, service items, and selected staff.

### `POST /templates`

```json
{
  "name": "10 Seans Masaj",
  "description": "İsteğe bağlı",
  "listPrice": 120000,
  "salePrice": 100000,
  "validityDays": 180,
  "isActive": true,
  "isOnlinePurchasable": false,
  "staffScope": "SELECTED",
  "selectedStaffIds": ["staff-uuid"],
  "deductOnNoShow": true,
  "isFreezable": false,
  "isTransferable": false,
  "items": [
    { "serviceId": "massage-service-uuid", "sessionCount": 10 }
  ]
}
```

`SELECTED` requires at least one `selectedStaffIds` entry. Service and staff IDs must belong to the business.

### `PATCH /templates/:templateId`

Accepts any subset of scalar template fields. Sold packages keep name, price, service name, and session snapshots.

### `DELETE /templates/:templateId`

Deletes the template. Existing sold packages remain usable from their immutable service, staff-scope, no-show, price, and name snapshots; their `templateId` becomes `null`.

## Package sales and customer packages

### `POST /sales`

Customer matching priority is `customerId`, then `manualCustomerId`, then normalized phone. Email is never used.

```json
{
  "templateId": "template-uuid",
  "customerId": "user-uuid",
  "manualCustomerId": null,
  "phone": "+905321234567",
  "startsOn": "2026-08-09",
  "soldByStaffId": "staff-uuid",
  "checkoutId": null,
  "paymentMethod": "CARD",
  "discount": 10000,
  "notes": "İsteğe bağlı"
}
```

Only one customer identifier is required. When `checkoutId` is omitted, the backend creates a Checkout in the same transaction and links it to the sale. Online payment processing is not part of F1.

Response summary:

```json
{
  "id": "customer-package-uuid",
  "businessId": "business-uuid",
  "templateId": "template-uuid",
  "customerId": "user-uuid",
  "manualCustomerId": null,
  "normalizedPhone": "+905321234567",
  "nameSnapshot": "10 Seans Masaj",
  "priceSnapshot": 100000,
  "startsAt": "2026-08-08T21:00:00.000Z",
  "endsAt": "2027-02-04T20:59:59.999Z",
  "status": "ACTIVE",
  "paymentMethod": "CARD",
  "discount": 10000,
  "checkoutId": "checkout-uuid",
  "items": [
    {
      "id": "item-uuid",
      "serviceId": "service-uuid",
      "serviceName": "Masaj",
      "totalSessions": 10,
      "reservedSessions": 0,
      "usedSessions": 0
    }
  ]
}
```

Available sessions are calculated as `totalSessions - reservedSessions - usedSessions`.

### `GET /customer-packages`

Optional query parameters: `customerId`, `manualCustomerId`, `phone`, `status`. If multiple identities are supplied, the same matching priority applies. Expired active rows are lazily transitioned to `EXPIRED` before listing.

### `GET /customer-packages/:customerPackageId`

Returns the sold package with items, usages, and its append-only ledger ordered oldest-first.

### `POST /customer-packages/:customerPackageId/adjustments`

```json
{
  "itemId": "customer-package-item-uuid",
  "direction": "DEBIT",
  "reason": "Telefonla kullanılan seans düzeltmesi"
}
```

`DEBIT` consumes one available session; `CREDIT` returns one used session. Both are locked, transactional, business-scoped, and record the authenticated user/staff in the ledger.

### `POST /customer-packages/:customerPackageId/actions`

```json
{
  "action": "EXTEND",
  "extensionDays": 30,
  "reason": "İşletme kaynaklı telafi"
}
```

Actions: `FREEZE`, `UNFREEZE`, `EXTEND`, `CANCEL`, `FULL_REFUND`, `PARTIAL_REFUND`. `extensionDays` is required for `EXTEND`. Freezing requires the sold package's `isFreezable` snapshot. Every action appends a zero-delta package-level ledger entry; financial refund execution is outside F1.

## Automatic appointment behavior

- Appointment creation searches eligible `ACTIVE` packages per `AppointmentService`, earliest expiry first, and creates a temporary `RESERVED` usage.
- Completion or appointment checkout converts `RESERVED` to `CONSUMED`.
- Customer/business cancellation converts `RESERVED` to `RELEASED` and restores availability.
- `NO_SHOW` consumes or releases according to the sold package template's `deductOnNoShow` setting.
- Repeated settlement calls are idempotent because only `RESERVED` usages are processed and `appointmentServiceId` is unique.
- Package item rows are locked with `SELECT ... FOR UPDATE` inside Serializable transactions, and database checks prevent negative balances.
