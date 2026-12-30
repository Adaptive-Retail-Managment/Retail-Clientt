# Form Audit for Action Form Redesign

## Current State Audit

### Already Dialog-Based (No conversion needed):
1. **Employee Forms (EmployeesPage.tsx)** - Already uses Dialog components
2. **Transfer Forms (TransfersPage.tsx)** - Already has NewTransferDialog
3. **Stock Adjustment (StockPage.tsx)** - Already has AdjustDialog
4. **Salary Management (SalaryPage.tsx)** - Already uses Dialogs for all actions
5. **Receiving (ReceivingPage.tsx)** - Already has NewReceivingDialog

### Full-Page Forms (Need conversion):
1. **Product Form (ProductFormPage.tsx)** - Full-page 3-step wizard
   - Step 1: Product Information
   - Step 2: Variants, Pricing & Stock
   - Step 3: Review & Save
   - **Action:** Convert to large modal (Dialog xl or full)
   - **Priority:** HIGH - Most complex and most used

2. **Purchase Order (PurchaseOrderFormPage.tsx)** - Full page
   - Supplier selection
   - Branch selection
   - Order lines
   - **Action:** Convert to Drawer (lg)
   - **Priority:** MEDIUM

## Conversion Priority

### Phase 1 (Critical):
1. Product Form → Large modal (Dialog xl)

### Phase 2 (Important):
2. Purchase Order → Drawer (lg)

### Phase 3 (Enhancements - if time permits):
- Employee dialogs → Consistency improvements
- Transfer dialog → Consistency improvements
- Other dialogs → Consistency improvements

## Technical Considerations

### Focus Management
- Existing Dialog component has good focus management
- Drawer component mirrors Dialog's focus trap
- Must ensure form inputs don't remount on every keystroke
- Stable React keys required

### State Preservation
- Forms must preserve underlying page state
- No navigation away from current page
- Refresh only relevant data after submission

### Component Reuse
- Reuse existing form logic from page components
- Extract form content into separate components
- Page components render the form; drawer components reuse the same content

### Permissions
- All existing permission checks must remain
- Backend enforcement remains authoritative
