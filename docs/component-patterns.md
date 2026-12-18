# shadcn/ui Component Patterns

> This document helps AI assistants understand built-in behaviors of shadcn/ui components to prevent adding redundant or conflicting elements.

---

## General Principles

1. **shadcn/ui components include sensible defaults** - Most interactive states (selected, checked, focused) are already handled visually
2. **Always check component source before adding custom elements** - Read `app/components/ui/[component].tsx` before implementing
3. **Radix UI primitives handle accessibility and indicators** - Built-in `ItemIndicator`, `Thumb`, etc. provide visual feedback
4. **Prefer composition over wrapping** - Extend components through children/slots, not wrapper elements

---

## Quick Reference: Built-in Features

| Component | Built-in Feature | Anti-pattern to Avoid |
|-----------|-----------------|----------------------|
| `SelectItem` | Checkmark indicator for selected state | Adding custom `<Check>` icon for selection |
| `Checkbox` | Check indicator, focus ring | Adding manual checked styling or icons |
| `RadioGroupItem` | Dot/circle indicator | Adding custom selected indicator |
| `Switch` | Thumb position indicator | Adding custom on/off icons inside |
| `DropdownMenuCheckboxItem` | Built-in checkmark | Adding custom Check icon |
| `DropdownMenuRadioItem` | Built-in dot indicator | Adding custom selected indicator |
| `AccordionTrigger` | Chevron with rotation animation | Adding custom open/close icons |
| `Dialog` | Focus trap, escape-to-close, overlay click | Adding custom close handlers for these |
| `Sheet` | Focus trap, escape-to-close, overlay click | Adding custom close handlers for these |
| `Toast` (Sonner) | Auto-dismiss, close button, stacking | Adding custom dismiss logic |
| `Tabs` | Active tab styling via data attributes | Adding custom active state classes |

---

## Detailed Examples

### SelectItem (Most Common Issue)

The `SelectItem` component includes a built-in checkmark indicator via Radix's `ItemIndicator`.

**Source: `app/components/ui/select.tsx`**
```tsx
function SelectItem({ children, ...props }) {
  return (
    <SelectPrimitive.Item {...props}>
      {/* Built-in checkmark - DO NOT DUPLICATE */}
      <span className="absolute right-2 ...">
        <SelectPrimitive.ItemIndicator>
          <CheckIcon className="size-4" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  )
}
```

**Correct Usage:**
```tsx
<SelectItem value="option1">
  <div className="flex items-center gap-2">
    <User className="h-4 w-4" />
    <span>Option 1</span>
    {/* NO check icon needed - SelectItem handles it */}
  </div>
</SelectItem>
```

**Anti-pattern (causes duplicate checkmarks):**
```tsx
<SelectItem value="option1">
  <div className="flex items-center gap-2">
    <User className="h-4 w-4" />
    <span>Option 1</span>
    {/* BAD: This creates a SECOND checkmark */}
    {isSelected && <Check className="h-4 w-4" />}
  </div>
</SelectItem>
```

---

### Checkbox

The `Checkbox` component includes a built-in check indicator.

**Correct Usage:**
```tsx
<div className="flex items-center gap-2">
  <Checkbox id="terms" checked={accepted} onCheckedChange={setAccepted} />
  <label htmlFor="terms">Accept terms</label>
  {/* NO custom check icon needed */}
</div>
```

**Anti-pattern:**
```tsx
<div className="flex items-center gap-2">
  {/* BAD: Adding manual check icon */}
  {accepted ? <CheckSquare /> : <Square />}
  <span onClick={() => setAccepted(!accepted)}>Accept terms</span>
</div>
```

---

### AccordionTrigger

The `AccordionTrigger` includes a chevron icon that rotates on open/close.

**Correct Usage:**
```tsx
<AccordionItem value="item-1">
  <AccordionTrigger>Section Title</AccordionTrigger>
  {/* Chevron is automatically included and animates */}
  <AccordionContent>Content here</AccordionContent>
</AccordionItem>
```

**Anti-pattern:**
```tsx
<AccordionItem value="item-1">
  <AccordionTrigger>
    <div className="flex justify-between w-full">
      <span>Section Title</span>
      {/* BAD: Duplicate chevron */}
      <ChevronDown className={isOpen ? "rotate-180" : ""} />
    </div>
  </AccordionTrigger>
</AccordionItem>
```

---

### Dialog/Sheet Close Behavior

`Dialog` and `Sheet` automatically close on:
- Escape key press
- Clicking the overlay
- Programmatic `onOpenChange(false)`

**Correct Usage:**
```tsx
<Dialog open={open} onOpenChange={setOpen}>
  <DialogContent>
    {/* Close button in corner is built into DialogContent */}
    <DialogHeader>
      <DialogTitle>Title</DialogTitle>
    </DialogHeader>
    {/* Content */}
  </DialogContent>
</Dialog>
```

**Anti-pattern:**
```tsx
<Dialog open={open} onOpenChange={setOpen}>
  <DialogContent>
    {/* BAD: Redundant escape handler - Dialog already handles this */}
    <div onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      {/* BAD: Redundant close button - DialogContent includes one */}
      <button onClick={() => setOpen(false)}>X</button>
    </div>
  </DialogContent>
</Dialog>
```

---

## How to Verify Built-in Behaviors

Before adding custom indicators or handlers, follow these steps:

1. **Read the component source:**
   ```
   app/components/ui/[component].tsx
   ```

2. **Look for Radix primitives that indicate built-in features:**
   - `ItemIndicator` - Selection/check indicators
   - `Thumb` - Switch/slider position
   - `Close` - Close buttons
   - `Overlay` - Backdrop click handling

3. **Check for existing icons in the JSX:**
   - `CheckIcon`, `ChevronDownIcon`, `X` icons
   - Any icon wrapped in an indicator primitive

4. **Review data attributes for state styling:**
   - `data-state="checked"`, `data-state="open"`
   - `data-selected`, `data-disabled`
   - These are used for CSS styling, not manual state tracking

---

## Icon Library Reminder

When you do need custom icons (for content, not indicators), always use Phosphor Icons:

```tsx
// Correct
import { User, Buildings, ShoppingCart } from '@phosphor-icons/react';

// Wrong - never use Lucide in feature components
import { User } from 'lucide-react';
```

Note: The shadcn/ui base components use Lucide internally (e.g., `CheckIcon` in SelectItem). This is fine for the UI primitives, but feature components should use Phosphor.

---

## References

- [shadcn/ui Documentation](https://ui.shadcn.com)
- [Radix UI Primitives](https://www.radix-ui.com/primitives)
- [Component source files](../app/components/ui/) in `app/components/ui/`
