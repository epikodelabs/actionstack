# React + TypeScript + ActionStack

A React demo that shows Actionstack working outside Angular. It is built through
the Streamix React builder (`@epikodelabs/streamix/react/builder:application`),
which compiles JSX into `.angular/.streamix/app2` and delegates to the Angular
`application` builder used by the rest of the workspace.

## Development

From the repository root:

```bash
npm run react:serve
```

This runs `ng serve app2`.

## Build

From the repository root:

```bash
npm run react:build
```

This runs `ng build app2`. The output is written to `dist/apps/app2/browser`.
