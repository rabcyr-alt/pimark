# pimark — pi renderer sample

A short document to exercise the renderer's distinctive output.

## Inline styles

Here is **bold**, *italic*, ~~struck~~, `inline code`, and a [link to pi](https://github.com/earendil-works/pi).

## Fenced code with syntax highlighting

```typescript
interface User {
  id: number;
  name: string;
}

export function greet(user: User): string {
  // say hello
  const greeting = `Hello, ${user.name}!`;
  return greeting;
}
```

## Tables

| Feature        | glow | pi / pimark |
| -------------- | :--: | :--------: |
| Box-drawn rows |  no  |    yes     |
| ANSI wrapping  | yes  |    yes     |
| Col widths     | fix  |   auto     |

## Blockquote

> This is a blockquote.
>
> It has a second paragraph and spans multiple lines so you can see how the
> `│ ` border is drawn and how wrapped lines stay inside it.

## Lists

- unordered item one
- unordered item two
  - nested a
  - nested b
- unordered item three

1. ordered first
2. ordered second
3. ordered third

- [x] done task
- [ ] todo task

## Horizontal rule

---

End of document.
