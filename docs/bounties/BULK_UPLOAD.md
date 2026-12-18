# Bulk Upload (CSV Import)

## Overview

Enable B2B customers to upload orders via CSV file. Customers can prepare orders offline in spreadsheet software, then import them directly into the cart for checkout.

## Business Value

- Critical feature for B2B customers placing large orders
- Reduces order entry time from hours to minutes
- Enables integration with customer procurement systems
- Reduces order entry errors vs. manual product selection
- Competitive requirement for B2B e-commerce

## User Stories

1. As a B2B customer, I want to upload a CSV file with SKUs and quantities
2. As a B2B customer, I want to download a template CSV to fill out
3. As a B2B customer, I want to see validation errors before adding to cart
4. As a B2B customer, I want to fix errors and re-upload
5. As a B2B customer, I want unrecognized SKUs flagged clearly
6. As a B2B customer, I want to review the parsed order before adding to cart
7. As a B2B customer, I want the upload to work with my existing cart

## Acceptance Criteria

- [ ] Upload interface accessible from cart page or dedicated route
- [ ] Downloadable CSV template with correct format
- [ ] Accepts CSV files up to 10MB
- [ ] Parses SKU (or product ID) and quantity columns
- [ ] Validates all rows before processing
- [ ] Shows validation report: valid items, invalid items, not found items
- [ ] Allows editing/removing items in preview
- [ ] "Add to Cart" adds all valid items
- [ ] Handles duplicate SKUs (combine quantities)
- [ ] Clear error messages for format issues
- [ ] Progress indicator for large files

---

# AI Agent Implementation Guide

## Architecture

### CSV Format

Minimal required columns:
```csv
sku,quantity
ABC-123,10
DEF-456,25
GHI-789,5
```

Extended format (optional columns):
```csv
sku,quantity,notes,unit
ABC-123,10,Rush order,each
DEF-456,25,,case
```

### Processing Flow

1. User uploads CSV file
2. Client parses CSV (no server round-trip for parsing)
3. Client extracts SKU + quantity pairs
4. API validates SKUs and returns product data
5. Preview shown with validation results
6. User confirms, items added to cart

## File Locations

### New Files to Create

| File | Purpose |
|------|---------|
| `app/components/features/bulk-upload/bulk-upload-dialog.tsx` | Main dialog component |
| `app/components/features/bulk-upload/upload-dropzone.tsx` | File drop area |
| `app/components/features/bulk-upload/upload-preview.tsx` | Preview table |
| `app/components/features/bulk-upload/upload-row.tsx` | Individual row in preview |
| `app/components/features/bulk-upload/template-download.tsx` | Template download button |
| `app/lib/csv/parser.ts` | CSV parsing utility |
| `app/lib/csv/validator.ts` | Row validation logic |
| `app/routes/api.bulk-validate.tsx` | API route for SKU validation |
| `app/routes/api.bulk-upload-template.tsx` | Serve CSV template |

### Files to Modify

| File | Changes |
|------|---------|
| `app/routes/cart.tsx` | Add "Upload CSV" button |

## Types

```typescript
interface CSVRow {
  rowNumber: number;
  sku: string;
  quantity: number;
  notes?: string;
  unit?: string;
  raw: string; // Original row for error display
}

interface ParseResult {
  success: boolean;
  rows: CSVRow[];
  errors: ParseError[];
}

interface ParseError {
  rowNumber: number;
  column?: string;
  message: string;
  raw: string;
}

interface ValidatedRow extends CSVRow {
  product: Product | null;
  status: 'valid' | 'not_found' | 'out_of_stock' | 'invalid_quantity';
  errorMessage?: string;
  currentPrice?: number;
  availableQuantity?: number;
}

interface ValidationResult {
  validRows: ValidatedRow[];
  invalidRows: ValidatedRow[];
  notFoundRows: ValidatedRow[];
  totalItems: number;
  estimatedTotal: number;
}
```

## CSV Parser

```typescript
// app/lib/csv/parser.ts
export function parseCSV(content: string): ParseResult {
  const lines = content.trim().split('\n');
  
  if (lines.length < 2) {
    return {
      success: false,
      rows: [],
      errors: [{ rowNumber: 0, message: 'File must contain header and at least one data row', raw: '' }],
    };
  }
  
  const header = lines[0].toLowerCase().split(',').map((h) => h.trim());
  const skuIndex = header.findIndex((h) => h === 'sku' || h === 'product_id' || h === 'item');
  const qtyIndex = header.findIndex((h) => h === 'quantity' || h === 'qty' || h === 'amount');
  
  if (skuIndex === -1) {
    return {
      success: false,
      rows: [],
      errors: [{ rowNumber: 1, message: 'Missing required column: sku', raw: lines[0] }],
    };
  }
  
  if (qtyIndex === -1) {
    return {
      success: false,
      rows: [],
      errors: [{ rowNumber: 1, message: 'Missing required column: quantity', raw: lines[0] }],
    };
  }
  
  const rows: CSVRow[] = [];
  const errors: ParseError[] = [];
  
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue; // Skip empty lines
    
    const values = parseCSVLine(line);
    const sku = values[skuIndex]?.trim();
    const qtyStr = values[qtyIndex]?.trim();
    const quantity = parseInt(qtyStr, 10);
    
    if (!sku) {
      errors.push({ rowNumber: i + 1, column: 'sku', message: 'SKU is required', raw: line });
      continue;
    }
    
    if (isNaN(quantity) || quantity < 1) {
      errors.push({ rowNumber: i + 1, column: 'quantity', message: 'Quantity must be a positive number', raw: line });
      continue;
    }
    
    rows.push({
      rowNumber: i + 1,
      sku,
      quantity,
      raw: line,
    });
  }
  
  return {
    success: errors.length === 0,
    rows,
    errors,
  };
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  
  for (const char of line) {
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  
  return result.map((v) => v.replace(/^"|"$/g, ''));
}
```

## UI Components

### BulkUploadDialog

```tsx
// app/components/features/bulk-upload/bulk-upload-dialog.tsx
import { useState, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Button } from '~/components/ui/button';
import { UploadSimple, Table, ShoppingCart } from '@phosphor-icons/react';
import { UploadDropzone } from './upload-dropzone';
import { UploadPreview } from './upload-preview';
import { TemplateDownload } from './template-download';
import { parseCSV } from '~/lib/csv/parser';

type Stage = 'upload' | 'preview' | 'success';

export function BulkUploadDialog() {
  const [isOpen, setIsOpen] = useState(false);
  const [stage, setStage] = useState<Stage>('upload');
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  
  const handleFileSelected = useCallback(async (file: File) => {
    setIsLoading(true);
    
    try {
      const content = await file.text();
      const parsed = parseCSV(content);
      
      if (!parsed.success || parsed.rows.length === 0) {
        // Show parse errors
        return;
      }
      
      // Validate SKUs against backend
      const response = await fetch('/api/bulk-validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: parsed.rows }),
      });
      
      const result = await response.json();
      setValidationResult(result);
      setStage('preview');
    } finally {
      setIsLoading(false);
    }
  }, []);
  
  const handleAddToCart = useCallback(async () => {
    if (!validationResult) return;
    
    setIsLoading(true);
    
    try {
      const response = await fetch('/api/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk-add',
          items: validationResult.validRows.map((row) => ({
            productId: row.product!.id,
            quantity: row.quantity,
          })),
        }),
      });
      
      if (response.ok) {
        setStage('success');
      }
    } finally {
      setIsLoading(false);
    }
  }, [validationResult]);
  
  return (
    <>
      <Button variant="outline" onClick={() => setIsOpen(true)}>
        <UploadSimple className="w-4 h-4 mr-2" />
        Upload CSV
      </Button>
      
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="font-display flex items-center gap-2">
              <Table className="w-5 h-5" />
              Bulk Upload
            </DialogTitle>
          </DialogHeader>
          
          {stage === 'upload' && (
            <div className="space-y-6 py-4">
              <TemplateDownload />
              <UploadDropzone 
                onFileSelected={handleFileSelected}
                isLoading={isLoading}
              />
            </div>
          )}
          
          {stage === 'preview' && validationResult && (
            <UploadPreview
              result={validationResult}
              onConfirm={handleAddToCart}
              onBack={() => setStage('upload')}
              isLoading={isLoading}
            />
          )}
          
          {stage === 'success' && (
            <div className="py-12 text-center space-y-4">
              <ShoppingCart className="w-16 h-16 mx-auto text-green-600" />
              <h3 className="text-xl font-semibold">Items added to cart!</h3>
              <Button onClick={() => setIsOpen(false)}>
                Continue Shopping
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
```

### UploadDropzone

```tsx
// app/components/features/bulk-upload/upload-dropzone.tsx
import { useCallback, useState } from 'react';
import { FileArrowUp, FileCsv } from '@phosphor-icons/react';

interface Props {
  onFileSelected: (file: File) => void;
  isLoading: boolean;
}

export function UploadDropzone({ onFileSelected, isLoading }: Props) {
  const [isDragging, setIsDragging] = useState(false);
  
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    const file = e.dataTransfer.files[0];
    if (file && file.name.endsWith('.csv')) {
      onFileSelected(file);
    }
  }, [onFileSelected]);
  
  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  }, [onFileSelected]);
  
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`
        border-2 border-dashed rounded-lg p-12 text-center transition-colors
        ${isDragging ? 'border-brand-primary bg-brand-primary/5' : 'border-muted'}
        ${isLoading ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}
      `}
    >
      <input
        type="file"
        accept=".csv"
        onChange={handleFileInput}
        className="hidden"
        id="csv-upload"
        disabled={isLoading}
      />
      
      <label htmlFor="csv-upload" className="cursor-pointer">
        <FileArrowUp className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
        <p className="text-lg font-medium mb-2">
          {isLoading ? 'Processing...' : 'Drop CSV file here or click to browse'}
        </p>
        <p className="text-sm text-muted-foreground">
          Accepts .csv files up to 10MB
        </p>
      </label>
    </div>
  );
}
```

## API Route

```typescript
// app/routes/api.bulk-validate.tsx
import type { Route } from './+types/api.bulk-validate';
import { createApiClient, getVariantsBySkus } from '~/lib/rest/api.server';

export async function action({ request }: Route.ActionArgs) {
  const api = await createApiClient(request);
  const { rows } = await request.json();
  
  // Extract unique SKUs
  const skus = [...new Set(rows.map((r: CSVRow) => r.sku))];
  
  // Batch fetch variants by SKU. New call in api.server.ts over
  // GET /variants?sku[]=… (needs backend support for a SKU list).
  const { data } = await getVariantsBySkus(api, { skus });
  const products = data?.variants ?? [];
  
  const productMap = new Map(products.map((p) => [p.sku, p]));
  
  // Combine duplicate SKUs
  const skuQuantities = new Map<string, number>();
  for (const row of rows) {
    skuQuantities.set(
      row.sku,
      (skuQuantities.get(row.sku) || 0) + row.quantity
    );
  }
  
  const validRows: ValidatedRow[] = [];
  const invalidRows: ValidatedRow[] = [];
  const notFoundRows: ValidatedRow[] = [];
  
  for (const row of rows) {
    const product = productMap.get(row.sku);
    const combinedQty = skuQuantities.get(row.sku) || row.quantity;
    
    if (!product) {
      notFoundRows.push({
        ...row,
        product: null,
        status: 'not_found',
        errorMessage: `SKU "${row.sku}" not found`,
      });
    } else if (!product.inStock) {
      invalidRows.push({
        ...row,
        product,
        status: 'out_of_stock',
        errorMessage: 'Product is out of stock',
        currentPrice: product.price,
      });
    } else if (product.quantity < combinedQty) {
      invalidRows.push({
        ...row,
        product,
        status: 'invalid_quantity',
        errorMessage: `Only ${product.quantity} available`,
        currentPrice: product.price,
        availableQuantity: product.quantity,
      });
    } else {
      validRows.push({
        ...row,
        product,
        status: 'valid',
        currentPrice: product.price,
        availableQuantity: product.quantity,
      });
    }
  }
  
  return Response.json({
    validRows,
    invalidRows,
    notFoundRows,
    totalItems: validRows.reduce((sum, r) => sum + r.quantity, 0),
    estimatedTotal: validRows.reduce(
      (sum, r) => sum + (r.currentPrice || 0) * r.quantity,
      0
    ),
  });
}
```

## Template Download

```typescript
// app/routes/api.bulk-upload-template.tsx
export function loader() {
  const template = `sku,quantity
ABC-123,10
DEF-456,25
GHI-789,5
`;
  
  return new Response(template, {
    headers: {
      'Content-Type': 'text/csv',
      'Content-Disposition': 'attachment; filename="bulk-order-template.csv"',
    },
  });
}
```

## Edge Cases

1. **Duplicate SKUs in file** - Combine quantities automatically
2. **Empty rows** - Skip silently
3. **Extra columns** - Ignore (allow customer's custom formats)
4. **BOM characters** - Handle UTF-8 BOM at file start
5. **Mac/Windows line endings** - Handle \r\n, \n, and \r
6. **Very large files** - Stream parsing, progress indicator
7. **Partial success** - Allow adding valid items only

## Testing Checklist

- [ ] Upload button accessible from cart
- [ ] Template downloads correctly
- [ ] Valid CSV parses without errors
- [ ] Invalid format shows clear error message
- [ ] Not found SKUs displayed separately
- [ ] Out of stock items marked appropriately
- [ ] Quantity validation works
- [ ] Duplicate SKUs combined
- [ ] Preview shows all items with prices
- [ ] Add to cart works for valid items
- [ ] Cart updated correctly after bulk add
- [ ] Large file (1000+ rows) handles efficiently
