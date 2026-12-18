# [Feature Name] Test Plan

> Last Updated: YYYY-MM-DD  
> Author: [Name]

## Overview

[1-2 sentences describing what's being tested and why this test plan exists.]

## Prerequisites

- [ ] Backend server running
- [ ] Frontend server running (`pnpm dev`)
- [ ] Test account(s) available
- [ ] [Any other requirements]

## Test Flow Diagram

```mermaid
flowchart TB
    subgraph flow1 [Flow 1 Name]
        A1[Step 1] --> A2[Step 2]
        A2 --> A3[Step 3]
    end
    
    subgraph flow2 [Flow 2 Name]
        B1[Step 1] --> B2[Step 2]
    end
    
    flow1 --> flow2
```

---

## Test Suite 1: [Suite Name]

### Test 1.1 - [Test Name]

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | Navigate to `/path` | Page displays correctly |
| 2 | Click "Button" | Expected behavior occurs |
| 3 | Verify [element] | Shows correct value |

### Test 1.2 - [Test Name]

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | [Action] | [Expected] |

---

## Test Suite 2: [Suite Name]

### Test 2.1 - [Test Name]

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | [Action] | [Expected] |

---

## Edge Cases

### Edge Case 1 - [Description]

| Step | Action | Expected Result |
|------|--------|-----------------|
| 1 | [Action] | [Expected] |

---

## Quick Smoke Test Checklist

- [ ] Critical path 1 works
- [ ] Critical path 2 works
- [ ] Error states handled
- [ ] Loading states shown

---

## Notes

- [Terminal to monitor for logs/codes]
- [Known issues or flaky tests]
- [Any workarounds needed]

---

## Related Documentation

- [Link to relevant architecture docs]
- [Link to related test plans]
- [Link to known issues]
