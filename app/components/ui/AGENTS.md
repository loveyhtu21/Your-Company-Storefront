# UI Components (shadcn/ui)

## Conventions

- Components follow [shadcn/ui](https://ui.shadcn.com) patterns
- Built on Radix UI primitives for accessibility
- Styled with Tailwind CSS + `class-variance-authority`
- Use `cn()` helper for conditional classes

## Adding Components

Use the shadcn CLI to add new components:

```bash
pnpm dlx shadcn@latest add [component-name]
```

Common components to add:
- `button`, `card`, `input`, `dialog`, `sheet`
- `dropdown-menu`, `select`, `tabs`
- `toast` (using sonner), `skeleton`

## Styling Patterns

### Class Merging

Always use `cn()` for conditional classes:

```typescript
import { cn } from '~/lib/utils';

<div className={cn(
  "base-classes",
  condition && "conditional-classes",
  className
)} />
```

### Component Variants

Use `cva` for variant-based styling:

```typescript
import { cva } from 'class-variance-authority';

const buttonVariants = cva(
  "base-classes",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        outline: "border border-input",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-9 px-3",
        lg: "h-11 px-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);
```

## Design Tokens

Use CSS variables for theming (defined in `app/app.css`):

| Token | Usage |
|-------|-------|
| `--primary` | Primary brand color |
| `--background` | Page background |
| `--foreground` | Text color |
| `--card` | Card backgrounds |
| `--border` | Border color |
| `--muted` | Muted backgrounds |

## Common Patterns

### Cards with Hover

```tsx
<Card className="group border-border/50 bg-card/50 backdrop-blur-sm transition-all hover:border-primary/50 hover:shadow-lg hover:shadow-primary/5">
```

### Glass Effect

```tsx
<div className="rounded-xl border border-border/50 bg-card/50 backdrop-blur-sm">
```

### Staggered Animation

```tsx
<div 
  className="animate-in fade-in slide-in-from-bottom-4 duration-500"
  style={{ animationDelay: `${index * 100}ms` }}
>
```

## Icons

**Always use Phosphor Icons**, never Lucide:

```typescript
// ✅ Correct
import { ShoppingCart } from '@phosphor-icons/react';

// ❌ Wrong
import { ShoppingCart } from 'lucide-react';
```

Standard icon size: `className="h-5 w-5"`
