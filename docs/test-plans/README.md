# Test Plans

This directory contains reusable manual test plans for QA and feature verification.

## Contents

| File | Feature | Status |
|------|---------|--------|
| [cart-functionality.md](./cart-functionality.md) | Shopping cart operations, merge, sync | Active |
| [_template.md](./_template.md) | Template for new test plans | Template |

## Creating New Test Plans

1. Copy `_template.md` to a new file with a descriptive name
2. Fill in the sections with your test cases
3. Add mermaid diagrams for complex flows
4. Include a quick smoke test checklist

### Naming Convention

Use `kebab-case` feature names:
- `cart-functionality.md`
- `checkout-flow.md`
- `auth-passwordless.md`
- `product-search.md`

## Test Plan Structure

Every test plan should include:

1. **Overview** - What's being tested and why
2. **Prerequisites** - Required setup before testing
3. **Test Suites** - Organized groups of test cases
4. **Edge Cases** - Boundary conditions and error scenarios
5. **Quick Checklist** - Smoke test for rapid verification
6. **Notes** - Credentials, known issues, workarounds

## Using Test Plans

### Manual Testing

Follow the step-by-step tables in each test suite. Each row should have:
- **Step**: Sequential number
- **Action**: What to do
- **Expected Result**: What should happen

### With AI Assistants

Reference test plans when working on features:

```
@docs/test-plans/cart-functionality.md
```

AI can use these to:
- Understand expected behavior
- Verify implementations
- Identify edge cases to handle

## Related Documentation

- [Architecture](../architecture.md) - System design and conventions
- [Troubleshooting](../troubleshooting/) - Known issues
